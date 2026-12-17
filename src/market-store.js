import { computed, reactive, watch } from 'vue'
import { DEFAULT_GIFTS, MARKET_CATEGORIES, MARKET_CATEGORY_COLORS, MARKET_CATEGORY_ICONS } from './market-data'

const STORAGE_KEY = 'zhengdu_market_state_v1'
const DEFAULT_GIFT_IDS = new Set(DEFAULT_GIFTS.map((item) => item.id))
const MAX_BOX_RECORDS = 500

export { MARKET_CATEGORIES, MARKET_CATEGORY_COLORS, MARKET_CATEGORY_ICONS }

function randomToken() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

function cleanNumber(value, fallback = 0) {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

function normalizeGood(good, fallback = {}) {
  if (!good || typeof good !== 'object') return null
  const id = String(good.id || fallback.id || '').trim()
  const name = String(good.name || fallback.name || '').trim()
  if (!id || !name) return null
  return {
    id,
    name: name.slice(0, 40),
    emoji: String(good.emoji || fallback.emoji || '🎁').trim().slice(0, 12) || '🎁',
    img: String(good.img || fallback.img || ''),
    price: Math.max(0, cleanNumber(good.price, cleanNumber(fallback.price, 0))),
    cat: String(good.cat || fallback.cat || '关怀').trim() || '关怀',
    wish: String(good.wish || fallback.wish || '送给你').trim().slice(0, 80) || '送给你',
  }
}

function normalizeBoxEntry(entry) {
  if (!entry || typeof entry !== 'object') return null
  const name = String(entry.name || entry.giftName || '').trim()
  if (!entry.id || !name) return null
  return {
    id: String(entry.id),
    giftId: String(entry.giftId || ''),
    name,
    emoji: String(entry.emoji || entry.giftEmoji || '🎁'),
    img: String(entry.img || entry.giftImg || ''),
    price: Math.max(0, cleanNumber(entry.price, 0)),
    cat: String(entry.cat || '关怀'),
    wish: String(entry.wish || '心意'),
    side: ['out', 'in', 'self'].includes(entry.side) ? entry.side : 'out',
    tm: cleanNumber(entry.tm, Date.now()),
    claimed: entry.claimed === 0 || entry.claimed === false ? 0 : 1,
    contactId: String(entry.contactId || ''),
    replies: Array.isArray(entry.replies)
      ? entry.replies.filter((item) => item && typeof item.text === 'string')
      : [],
  }
}

function normalizeWishEntry(entry) {
  if (!entry || typeof entry !== 'object') return null
  const name = String(entry.name || '').trim()
  const rawId = String(entry.id || entry.giftId || '').trim()
  if (!rawId || !name) return null
  const source = entry.source === 'wishlist' ? 'wishlist' : 'market'
  const addedBy = entry.addedBy === 'contact' ? 'contact' : 'me'
  let baseKey = String(entry.baseKey || '').trim()
  if (!baseKey) {
    const rawKey = String(entry.key || '').trim()
    if (rawKey) baseKey = rawKey.replace(/^(me|contact):/, '')
  }
  if (!baseKey) {
    if (source === 'wishlist') {
      const wishId = String(entry.wishId || rawId).replace(/^wish:/, '')
      baseKey = `wish:${wishId}`
    } else {
      baseKey = `market:${String(entry.giftId || rawId)}`
    }
  }
  const key = `${addedBy}:${baseKey}`
  return {
    key,
    baseKey,
    id: rawId,
    giftId: String(entry.giftId || rawId),
    source,
    wishId: String(entry.wishId || ''),
    name: name.slice(0, 40),
    emoji: String(entry.emoji || (source === 'wishlist' ? '✦' : '🎁')).trim().slice(0, 12) || '🎁',
    img: String(entry.img || ''),
    price: Math.max(0, cleanNumber(entry.price, 0)),
    cat: String(entry.cat || (source === 'wishlist' ? '我的心愿' : '关怀')).trim(),
    wish: String(entry.wish || '').trim().slice(0, 80),
    addedBy,
    addedByContactId: String(entry.addedByContactId || ''),
    addedByName: String(entry.addedByName || '').trim().slice(0, 30),
    tm: cleanNumber(entry.tm, Date.now()),
  }
}
function defaultMarketState() {
  return {
    version: 1,
    customGoods: [],
    deletedDefaults: [],
    wishlist: [],
    box: [],
    settings: {
      giftInOn: true,
      giftInPct: 5,
      giftReplyOn: true,
      giftReplyPct: 60,
    },
  }
}

function loadMarketState() {
  const fallback = defaultMarketState()
  if (typeof localStorage === 'undefined') return fallback
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (!saved || typeof saved !== 'object') return fallback
    const customGoods = (Array.isArray(saved.customGoods) ? saved.customGoods : [])
      .map((item) => normalizeGood(item))
      .filter(Boolean)
      .slice(0, 500)
    const deletedDefaults = [...new Set(
      (Array.isArray(saved.deletedDefaults) ? saved.deletedDefaults : [])
        .map((id) => String(id || '').trim())
        .filter((id) => DEFAULT_GIFT_IDS.has(id))
    )]
    const rawWishlist = Array.isArray(saved.wishlist)
      ? saved.wishlist
      : (Array.isArray(saved.wishlist?.my) ? saved.wishlist.my : [])
    const wishlist = rawWishlist
      .map((item) => normalizeWishEntry(item))
      .filter(Boolean)
      .slice(0, 400)
    return {
      version: 1,
      customGoods,
      deletedDefaults,
      wishlist,
      box: (Array.isArray(saved.box) ? saved.box : [])
        .map((item) => normalizeBoxEntry(item))
        .filter(Boolean)
        .slice(0, MAX_BOX_RECORDS),
      settings: {
        ...fallback.settings,
        ...(saved.settings && typeof saved.settings === 'object' ? saved.settings : {}),
      },
    }
  } catch {
    return fallback
  }
}

export const marketState = reactive(loadMarketState())

export const marketCatalog = computed(() => {
  const overrides = new Map(
    marketState.customGoods
      .filter((item) => DEFAULT_GIFT_IDS.has(item.id))
      .map((item) => [item.id, item])
  )
  const deleted = new Set(marketState.deletedDefaults)
  const defaults = DEFAULT_GIFTS
    .filter((item) => !deleted.has(item.id))
    .map((item) => ({
      ...item,
      ...(overrides.get(item.id) || {}),
      isDefault: true,
    }))
  const customs = marketState.customGoods
    .filter((item) => !DEFAULT_GIFT_IDS.has(item.id))
    .map((item) => ({ ...item, isCustom: true }))
  return [...defaults, ...customs]
})

export function marketGiftById(id) {
  return marketCatalog.value.find((item) => item.id === String(id || '')) || null
}

export function saveMarketGood(payload, editingId = '') {
  const base = editingId ? marketGiftById(editingId) : null
  const id = editingId || `g_custom_${randomToken()}`
  const good = normalizeGood({ ...payload, id }, base || {})
  if (!good) return null
  const index = marketState.customGoods.findIndex((item) => item.id === id)
  if (index >= 0) marketState.customGoods.splice(index, 1, good)
  else marketState.customGoods.push(good)
  if (DEFAULT_GIFT_IDS.has(id)) {
    marketState.deletedDefaults = marketState.deletedDefaults.filter((item) => item !== id)
  }
  return good
}

export function deleteMarketGood(id) {
  const key = String(id || '')
  if (!key) return false
  if (DEFAULT_GIFT_IDS.has(key)) {
    if (!marketState.deletedDefaults.includes(key)) marketState.deletedDefaults.push(key)
    marketState.customGoods = marketState.customGoods.filter((item) => item.id !== key)
    return true
  }
  const before = marketState.customGoods.length
  marketState.customGoods = marketState.customGoods.filter((item) => item.id !== key)
  return marketState.customGoods.length !== before
}

export function restoreDefaultMarketGoods() {
  marketState.deletedDefaults = []
  marketState.customGoods = marketState.customGoods.filter((item) => !DEFAULT_GIFT_IDS.has(item.id))
}

export function recordGiftBox(gift, side = 'out', wish = '', contactId = '') {
  if (!gift) return null
  const price = Math.max(0, cleanNumber(gift.price, 0))
  const entry = {
    id: `gb_${randomToken()}`,
    giftId: String(gift.id || ''),
    name: String(gift.name || '礼物'),
    emoji: String(gift.emoji || '🎁'),
    img: String(gift.img || ''),
    price,
    cat: String(gift.cat || '关怀'),
    wish: String(wish || gift.wish || '心意').trim() || '心意',
    side,
    tm: Date.now(),
    claimed: side === 'out' ? 1 : 0,
    contactId: String(contactId || ''),
    replies: [],
  }
  marketState.box.unshift(entry)
  if (marketState.box.length > MAX_BOX_RECORDS) marketState.box.splice(MAX_BOX_RECORDS)
  return entry
}

export function claimGiftBoxEntry(id) {
  const entry = marketState.box.find((item) => item.id === String(id || ''))
  if (!entry || entry.claimed) return false
  entry.claimed = 1
  return true
}

export function removeGiftBoxEntry(id) {
  const before = marketState.box.length
  marketState.box = marketState.box.filter((item) => item.id !== String(id || ''))
  return marketState.box.length !== before
}

function marketWishlistBaseKey(item) {
  if (!item) return ''
  if (item.baseKey) return String(item.baseKey)
  if (item.source === 'wishlist') {
    const id = String(item.wishId || item.id || '').replace(/^wish:/, '')
    return id ? `wish:${id}` : ''
  }
  const id = String(item.giftId || item.id || '')
  return id ? `market:${id}` : ''
}

export function marketWishlistKey(item, owner = 'me') {
  const baseKey = marketWishlistBaseKey(item)
  if (!baseKey) return ''
  return `${owner === 'contact' ? 'contact' : 'me'}:${baseKey}`
}

export function isInMarketWishlist(item, owner = '') {
  const baseKey = marketWishlistBaseKey(item)
  if (!baseKey) return false
  const targetOwner = owner || (item?.addedBy === 'contact' ? 'contact' : 'me')
  return marketState.wishlist.some((entry) =>
    entry.addedBy === targetOwner &&
    (entry.baseKey === baseKey || entry.key === `${targetOwner}:${baseKey}`)
  )
}

export function addMarketWishlist(item) {
  if (!item) return false
  const owner = item.addedBy === 'contact' ? 'contact' : 'me'
  const baseKey = marketWishlistBaseKey(item)
  if (!baseKey || isInMarketWishlist(item, owner)) return false
  const entry = normalizeWishEntry({
    ...item,
    addedBy: owner,
    baseKey,
    id: String(item.id || item.wishId || ''),
    giftId: String(item.giftId || item.wishId || item.id || ''),
    tm: Date.now(),
  })
  if (!entry) return false
  marketState.wishlist.unshift(entry)
  if (marketState.wishlist.length > 400) marketState.wishlist.splice(400)
  return true
}

export function removeMarketWishlist(itemOrKey) {
  if (!itemOrKey) return false
  const before = marketState.wishlist.length
  if (typeof itemOrKey === 'string') {
    marketState.wishlist = marketState.wishlist.filter((entry) => entry.key !== itemOrKey)
  } else {
    const owner = itemOrKey.addedBy === 'contact' ? 'contact' : 'me'
    const baseKey = marketWishlistBaseKey(itemOrKey)
    marketState.wishlist = marketState.wishlist.filter((entry) =>
      !(entry.addedBy === owner && (entry.key === itemOrKey.key || entry.baseKey === baseKey))
    )
  }
  return marketState.wishlist.length !== before
}

export function toggleMarketWishlist(item, owner = 'me') {
  if (!item) return false
  const targetOwner = owner === 'contact' ? 'contact' : 'me'
  const target = { ...item, addedBy: targetOwner }
  if (isInMarketWishlist(target, targetOwner)) {
    removeMarketWishlist(target)
    return false
  }
  addMarketWishlist(target)
  return true
}
let saveTimer = null
function persistMarketState() {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(marketState))
  } catch {}
}
watch(
  marketState,
  () => {
    if (typeof window === 'undefined') return
    clearTimeout(saveTimer)
    saveTimer = window.setTimeout(persistMarketState, 120)
  },
  { deep: true }
)

export function saveMarketStateNow() {
  clearTimeout(saveTimer)
  persistMarketState()
}