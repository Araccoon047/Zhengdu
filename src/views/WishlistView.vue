<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { chatState, contactDisplayName, primaryContact, sendOutgoing } from '../chat'
import { settings } from '../settings'
import { imageFileToDataUrl } from '../image-utils'
import SafeImage from '../components/SafeImage.vue'
import {
  MARKET_CATEGORIES,
  MARKET_CATEGORY_COLORS,
  MARKET_CATEGORY_ICONS,
  claimGiftBoxEntry,
  deleteMarketGood,
  isInMarketWishlist,
  removeMarketWishlist,
  toggleMarketWishlist,
  marketCatalog,
  marketState,
  recordGiftBox,
  removeGiftBoxEntry,
  restoreDefaultMarketGoods,
  saveMarketGood,
} from '../market-store'
import {
  WISHLIST_COMPLETION_MESSAGE,
  acceptWishOrder,
  addRandomWishlistItemByContact,
  addWishlistItem,
  clearWishOrderFocus,
  completeWishOrder,
  createContactOrder,
  formatWishDate,
  formatWishPrice,
  normalizeWishWidgetSize,
  rejectWishOrder,
  removeWishlistItem,
  sendWishOrderToChat,
  updateWishlistItem,
  wishlistState,
  wishlistStats,
} from '../wishlist'
const activeTab = ref('shop')
const orderFilter = ref('all')
const itemEditorOpen = ref(false)
const editingItemId = ref('')
const imageInput = ref(null)
const itemImageBusy = ref(false)
const receiptOpen = ref(false)
const selectedOrderId = ref('')
const printSerial = ref(0)
const completionOpen = ref(false)
const notice = ref('')
let noticeTimer = null

const marketCategory = ref('全部')
const marketSearch = ref('')
const marketManage = ref(false)
const checkoutGift = ref(null)
const checkoutWish = ref('')
const checkoutRecipientId = ref('')
const goodEditorOpen = ref(false)
const editingMarketGoodId = ref('')
const goodDraft = ref(emptyGoodDraft())
const goodImageInput = ref(null)
const boxTab = ref('in')
const wishlistOwnerTab = ref('me')

const itemDraft = ref(emptyItemDraft())
const contacts = computed(() => Array.isArray(chatState.contacts) ? chatState.contacts : [])
const items = computed(() => wishlistState.items)
const myWishlist = computed(() => marketState.wishlist.filter((entry) => entry.addedBy !== 'contact'))
const contactWishlist = computed(() => marketState.wishlist.filter((entry) => entry.addedBy === 'contact'))
const currentWishlist = computed(() => wishlistOwnerTab.value === 'contact' ? contactWishlist.value : myWishlist.value)
const orders = computed(() => wishlistState.orders)
const selectedOrder = computed(() => orders.value.find((order) => order.id === selectedOrderId.value) || null)
const filteredOrders = computed(() => {
  if (orderFilter.value === 'all') return orders.value
  return orders.value.filter((order) => order.status === orderFilter.value)
})
const tabs = [
  { id: 'shop', label: '商城' },
  { id: 'wishlist', label: '心愿单' },
  { id: 'tickets', label: '票夹' },
  { id: 'giftbox', label: '心意柜' },
]
const shopCategories = computed(() => ['全部', '我的心愿', ...MARKET_CATEGORIES])
const wishShopItems = computed(() => wishlistState.items.map((item) => ({
  id: `wish:${item.id}`,
  wishId: item.id,
  source: 'wishlist',
  name: item.name,
  emoji: item.emoji || '✦',
  img: !item.noImage && item.image ? item.image : '',
  price: Math.max(0, Number(item.price) || 0),
  cat: '我的心愿',
  wish: item.wish || (item.exclusiveContactId ? '限定联系人可送' : '直接送出这份心愿'),
  limit: item.limit,
  exclusiveContactId: item.exclusiveContactId || '',
  marketGiftId: item.marketGiftId || '',
})))
const combinedShopItems = computed(() => [
  ...wishShopItems.value,
  ...marketCatalog.value.map((gift) => ({ ...gift, source: 'market' })),
])
const filteredShopItems = computed(() => {
  const keyword = marketSearch.value.trim().toLowerCase()
  return combinedShopItems.value.filter((gift) => {
    if (keyword) return `${gift.name} ${gift.wish || ''} ${gift.cat || ''}`.toLowerCase().includes(keyword)
    return marketCategory.value === '全部' || gift.cat === marketCategory.value
  })
})
const checkoutRecipient = computed(() =>
  contacts.value.find((contact) => contact.id === checkoutRecipientId.value) || contacts.value[0] || null
)
const checkoutRecipientName = computed(() => checkoutRecipient.value ? contactDisplayName(checkoutRecipient.value) : 'TA')
const boxLists = computed(() => ({
  in: marketState.box.filter((item) => item.side === 'in'),
  out: marketState.box.filter((item) => item.side === 'out'),
  self: marketState.box.filter((item) => item.side === 'self'),
}))
const currentBoxList = computed(() => boxLists.value[boxTab.value] || [])
const marketStats = computed(() => ({
  in: boxLists.value.in.length,
  out: boxLists.value.out.length,
  self: boxLists.value.self.length,
}))
const hasRestorableGoods = computed(() =>
  marketState.deletedDefaults.length > 0 ||
  marketState.customGoods.some((item) => marketCatalog.value.some((base) => base.id === item.id && base.isDefault))
)
const filters = [
  { id: 'all', label: '全部' },
  { id: 'pending', label: '待处理' },
  { id: 'accepted', label: '待完成' },
  { id: 'completed', label: '已完成' },
  { id: 'rejected', label: '已拒绝' },
]

function emptyItemDraft() {
  return {
    name: '',
    price: '',
    limit: 1,
    image: '',
    noImage: true,
    exclusiveContactId: '',
  }
}
function emptyGoodDraft() {
  return { name: '', emoji: '🎁', price: '', cat: '关怀', wish: '', img: '' }
}
function colorOf(category) {
  return MARKET_CATEGORY_COLORS[category] || '#f2f2f5'
}
function iconOf(category) {
  return category === '全部' ? '🎁' : (MARKET_CATEGORY_ICONS[category] || '🎁')
}
function defaultRecipientId() {
  if (chatState.activeId && contacts.value.some((contact) => contact.id === chatState.activeId)) return chatState.activeId
  return primaryContact()?.id || contacts.value[0]?.id || ''
}
function marketGiftInWishlist(gift) {
  return isInMarketWishlist(gift, 'me')
}

function openGiftCheckout(gift) {
  if (!gift) return
  checkoutGift.value = { ...gift }
  checkoutWish.value = gift.wish || '心意'
  checkoutRecipientId.value = defaultRecipientId()
}
function onShopCardClick(gift) {
  if (!gift) return
  if (gift.source === 'wishlist') {
    if (marketManage.value) openWishlistItemEditor(gift)
    else openGiftCheckout(gift)
    return
  }
  if (marketManage.value) openGoodEditor(gift)
  else openGiftCheckout(gift)
}
function closeCheckout() {
  checkoutGift.value = null
}
function toggleShopWishlist(gift) {
  const added = toggleMarketWishlist(gift, 'me')
  showNotice(added ? '已加入心愿单' : '已从心愿单移除')
  return added
}
function toggleCheckoutWishlist() {
  const gift = checkoutGift.value
  if (!gift) return
  const added = toggleMarketWishlist(gift, 'me')
  showNotice(added ? '已加入心愿单' : '已从心愿单移除')
}
function removeUnifiedWish(entry) {
  if (!entry) return
  removeMarketWishlist(entry)
  showNotice('已从心愿单移除')
}
function sendCheckoutGift() {
  const gift = checkoutGift.value
  const contact = checkoutRecipient.value
  if (!gift || !contact) {
    showNotice('请先在聊天里添加联系人')
    return
  }
  const wish = checkoutWish.value.trim() || gift.wish || '心意'
  const entry = recordGiftBox(gift, 'out', wish, contact.id)
  const sent = sendOutgoing({
    type: 'gift',
    text: gift.name,
    giftName: gift.name,
    giftWish: wish,
    note: wish,
    giftEmoji: gift.emoji || (gift.source === 'wishlist' ? '✨' : '🎁'),
    giftImg: gift.img || '',
    giftPrice: Math.max(0, Number(gift.price) || 0),
    giftCat: gift.cat || '关怀',
    giftSelf: false,
    giftStatus: 'accepted',
    giftBoxId: entry?.id || '',
    giftRecipientId: contact.id,
    giftRecipientName: contactDisplayName(contact),
    giftSourceGroup: gift.source === 'wishlist' ? '我想要这个！ · 我的心愿' : `我想要这个！ · ${gift.cat || '礼物'}`,
  }, { targetKind: 'contact', targetId: contact.id })
  if (!sent) {
    if (entry) removeGiftBoxEntry(entry.id)
    showNotice('发送失败，请重试')
    return
  }
  closeCheckout()
  showNotice(`已送给 ${contactDisplayName(contact)}，聊天里同步出现礼物卡片`)
}
function openWishlistItemEditor(gift) {
  const item = wishlistState.items.find((entry) => entry.id === (gift?.wishId || gift?.id))
  if (item) openItemEditor(item)
}
function openGoodEditor(gift = null) {
  if (gift?.source === 'wishlist') return
  const marketGift = gift ? (marketCatalog.value.find((entry) => entry.id === gift.id) || gift) : null
  editingMarketGoodId.value = marketGift?.id || ''
  goodDraft.value = marketGift ? {
    name: marketGift.name || '',
    emoji: marketGift.emoji || '🎁',
    price: String(marketGift.price ?? ''),
    cat: marketGift.cat || '关怀',
    wish: marketGift.wish || '',
    img: marketGift.img || '',
  } : emptyGoodDraft()
  goodEditorOpen.value = true
  marketManage.value = false
}
function closeGoodEditor() {
  goodEditorOpen.value = false
  editingMarketGoodId.value = ''
}
function pickGoodImage() {
  goodImageInput.value?.click()
}
async function onGoodImage(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  try {
    const src = await imageFileToDataUrl(file, 720, 0.84)
    if (src) goodDraft.value.img = src
  } catch {
    showNotice('图片读取失败，请换一张图片')
  }
}
function saveGood() {
  const name = goodDraft.value.name.trim()
  if (!name) {
    showNotice('先填写商品名称')
    return
  }
  const saved = saveMarketGood({
    name,
    emoji: goodDraft.value.emoji.trim() || '🎁',
    price: Math.max(0, Number(goodDraft.value.price) || 0),
    cat: goodDraft.value.cat || '关怀',
    wish: goodDraft.value.wish.trim() || '送给你',
    img: goodDraft.value.img,
  }, editingMarketGoodId.value)
  if (!saved) {
    showNotice('保存失败，请重试')
    return
  }
  closeGoodEditor()
  showNotice('商品已保存')
}
function removeGood(gift) {
  if (!gift || gift.source === 'wishlist') return
  if (!window.confirm(`删除商品“${gift.name}”？`)) return
  deleteMarketGood(gift.id)
  showNotice('商品已删除')
}
function restoreGoods() {
  if (!window.confirm('恢复默认商品？自定义商品会保留。')) return
  restoreDefaultMarketGoods()
  marketManage.value = false
  showNotice('已恢复默认商品')
}
function claimBoxGift(entry) {
  if (!entry || entry.claimed) return
  if (claimGiftBoxEntry(entry.id)) showNotice('已领取这份礼物')
}
function boxLabel(entry) {
  const contact = entry.contactId ? contacts.value.find((item) => item.id === entry.contactId) : primaryContact()
  const name = contact ? contactDisplayName(contact) : 'TA'
  if (entry.side === 'in') return `${name} 送我`
  if (entry.side === 'self') return `${name} 自己买的`
  return `我 送 ${name}`
}
function formatBoxTime(tm) {
  const d = new Date(Number(tm) || Date.now())
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
function showNotice(text) {
  notice.value = String(text || '')
  window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => {
    if (notice.value === text) notice.value = ''
  }, 2400)
}
function contactLabel(contact) {
  return contactDisplayName(contact)
}
function statusLabel(status) {
  return {
    pending: '待接受',
    accepted: '待完成',
    completed: '已完成',
    rejected: '已拒绝',
  }[status] || status
}
function itemsSummary(order) {
  return order.items.map((item) => `${item.name} × ${item.qty}`).join('；')
}
function openItemEditor(item = null) {
  editingItemId.value = item?.id || ''
  itemDraft.value = item
    ? {
        name: item.name,
        price: String(item.price || ''),
        limit: item.limit,
        image: item.image || '',
        noImage: item.noImage !== false,
        exclusiveContactId: item.exclusiveContactId || '',
      }
    : emptyItemDraft()
  itemEditorOpen.value = true
}
function closeItemEditor() {
  if (itemImageBusy.value) return
  itemEditorOpen.value = false
  editingItemId.value = ''
}
function chooseItemImage() {
  imageInput.value?.click()
}
async function onItemImage(event) {
  const file = event.target.files?.[0]
  if (!file) return
  itemImageBusy.value = true
  try {
    itemDraft.value.image = await imageFileToDataUrl(file, 720, 0.84)
    itemDraft.value.noImage = false
  } catch {
    showNotice('图片读取失败，请换一张图片重试')
  } finally {
    itemImageBusy.value = false
    event.target.value = ''
  }
}
function saveItem() {
  const name = itemDraft.value.name.trim()
  if (!name) {
    showNotice('先给愿望起一个名字')
    return
  }
  const payload = {
    name,
    price: Math.max(0, Number(itemDraft.value.price) || 0),
    limit: Math.max(1, Math.min(99, Math.round(Number(itemDraft.value.limit) || 1))),
    image: itemDraft.value.image,
    noImage: Boolean(itemDraft.value.noImage),
    exclusiveContactId: itemDraft.value.exclusiveContactId || '',
  }
  if (editingItemId.value) updateWishlistItem(editingItemId.value, payload)
  else addWishlistItem(payload)
  itemEditorOpen.value = false
  editingItemId.value = ''
  showNotice('愿望已保存')
}
function deleteItem() {
  if (!editingItemId.value) return
  if (!window.confirm(`删除“${itemDraft.value.name}”？`)) return
  removeWishlistItem(editingItemId.value)
  itemEditorOpen.value = false
  editingItemId.value = ''
  showNotice('愿望已删除')
}
function openReceipt(order) {
  if (!order) return
  selectedOrderId.value = order.id
  printSerial.value += 1
  receiptOpen.value = true
}
function closeReceipt() {
  receiptOpen.value = false
  selectedOrderId.value = ''
}
function acceptOrder(order) {
  if (!acceptWishOrder(order.id)) return
  showNotice('已接受订单，完成后记得标记完成')
}
function rejectOrder(order) {
  if (!rejectWishOrder(order.id)) return
  showNotice('已拒绝订单，TA 会主动来找你')
}
function finishOrder(order) {
  if (!completeWishOrder(order.id)) return
  completionOpen.value = true
}
function sendToChat(order) {
  if (sendWishOrderToChat(order.id)) showNotice('订单已发送到聊天')
  else showNotice('发送失败，请检查联系人是否还在')
}
function handleFocusedOrder() {
  const id = wishlistState.focusOrderId
  if (!id) return
  const order = orders.value.find((item) => item.id === id)
  if (order) {
    activeTab.value = 'tickets'
    openReceipt(order)
  }
  clearWishOrderFocus()
}
function normalizeWidgetSizeInput() {
  wishlistState.widgetSize = normalizeWishWidgetSize(wishlistState.widgetSize)
}
function syncWidgetLayout(enabled) {
  if (!Array.isArray(settings.homeLayout)) settings.homeLayout = []
  const hidden = new Set(Array.isArray(settings.homeLayoutHiddenIds) ? settings.homeLayoutHiddenIds : [])
  const existing = settings.homeLayout.find((item) => item.id === 'wish-widget')
  if (enabled) {
    hidden.delete('wish-widget')
    if (!existing) settings.homeLayout.push({ id: 'wish-widget', page: 2, x: 1, y: 2 })
    else if (existing.page === 1 && existing.x === 2 && existing.y === 2) {
      existing.page = 2
      existing.x = 1
      existing.y = 2
    }
  } else {
    hidden.add('wish-widget')
    if (existing) settings.homeLayout = settings.homeLayout.filter((item) => item.id !== 'wish-widget')
  }
  settings.homeLayoutHiddenIds = [...hidden]
}
function makeTestWishAdd() {
  const result = addRandomWishlistItemByContact(wishlistState.preferredContactId || '')
  if (!result) {
    showNotice('所有物品都已经在心愿单里了')
    return
  }
  activeTab.value = 'wishlist'
  wishlistOwnerTab.value = 'contact'
  showNotice(`${result.contactName} 把「${result.item.name}」加入了心愿单`)
}
function handleWishOrderEvent(event) {
  const id = String(event?.detail?.id || '')
  if (!id) return
  const order = orders.value.find((item) => item.id === id)
  if (order) openReceipt(order)
  clearWishOrderFocus()
}

onMounted(() => {
  handleFocusedOrder()
  window.addEventListener('zhengdu:wish-order', handleWishOrderEvent)
})
onUnmounted(() => { window.clearTimeout(noticeTimer); window.removeEventListener('zhengdu:wish-order', handleWishOrderEvent) })
</script>

<template>
  <section class="wish-app">
    <header class="wish-app-head">
      <div>
        <span class="wish-kicker">WISH LIST &amp; MARKET</span>
        <h1>我想要这个！</h1>
        <p>{{ items.length }} 个心愿 · {{ marketCatalog.length }} 件好物</p>
      </div>
    </header>

    <nav class="wish-top-tabs" aria-label="我想要这个 APP 导航">
      <button v-for="tab in tabs" :key="tab.id" type="button" :class="{ active: activeTab === tab.id }" @click="activeTab = tab.id">{{ tab.label }}</button>
    </nav>

    <div v-if="notice" class="wish-notice">{{ notice }}</div>

    <template v-if="activeTab === 'shop'">
      <div class="wish-shop-head">
        <div class="wish-shop-copy">
          <span>WISH &amp; MARKET</span>
          <strong>商城</strong>
          <small>「我想要这个！」里的物品也已经加入商城，可以直接送出</small>
        </div>
        <div class="wish-shop-actions">
          <button class="primary" type="button" @click="openItemEditor()">＋ 添加愿望</button>
          <button type="button" @click="openGoodEditor(null)">＋ 上传商品</button>
          <button type="button" @click="marketManage = !marketManage">{{ marketManage ? '完成管理' : '管理' }}</button>
          <button v-if="marketManage && hasRestorableGoods" type="button" @click="restoreGoods">恢复默认</button>
        </div>
      </div>

      <div class="market-cats" role="tablist" aria-label="商城分类">
        <button
          v-for="category in shopCategories"
          :key="category"
          class="market-cat"
          :class="{ sel: marketCategory === category && !marketSearch.trim() }"
          type="button"
          @click="marketCategory = category; marketSearch = ''"
        >
          <span class="market-cat-ico" :style="{ background: colorOf(category) }">{{ iconOf(category) }}</span>
          <span class="market-cat-name">{{ category }}</span>
        </button>
      </div>

      <div class="market-search-row">
        <input v-model="marketSearch" class="market-search" type="search" maxlength="20" placeholder="搜索商城商品或我的心愿" />
        <button v-if="marketSearch" class="market-search-clear" type="button" aria-label="清空搜索" @click="marketSearch = ''">✕</button>
      </div>

      <div class="market-grid wish-market-grid">
        <div
          v-for="gift in filteredShopItems"
          :key="gift.id"
          class="gift-item"
          :class="{ manage: marketManage && gift.source === 'market' }"
          :style="{ '--gift-cat-color': colorOf(gift.cat) }"
          role="button"
          tabindex="0"
          @click="onShopCardClick(gift)"
          @keydown.enter="onShopCardClick(gift)"
        >
          <div class="gift-item-top" :style="{ background: `linear-gradient(160deg, ${colorOf(gift.cat)}, var(--theme-surface))` }">
            <div class="gift-item-emoji">
              <SafeImage v-if="gift.img" :src="gift.img" alt="" class="gift-item-img" />
              <template v-else>{{ gift.emoji || '🎁' }}</template>
            </div>
          </div>
          <div class="gift-item-body">
            <div class="gift-item-name">{{ gift.name }}</div>
            <div class="gift-item-price">{{ formatWishPrice(gift.price) }}</div>
            <span v-if="gift.source === 'wishlist'" class="wish-source-badge">我的心愿</span>
            <button class="gift-wishlist-btn" :class="{ added: marketGiftInWishlist(gift) }" type="button" @click.stop="toggleShopWishlist(gift)">
              {{ marketGiftInWishlist(gift) ? '✓ 已在心愿单' : '＋ 心愿单' }}
            </button>
          </div>

          <button v-if="gift.source === 'market' && marketManage" class="gift-item-edit" type="button" aria-label="编辑商品" @click.stop="openGoodEditor(gift)">✎</button>
          <button v-if="gift.source === 'market' && marketManage" class="gift-item-del" type="button" aria-label="删除商品" @click.stop="removeGood(gift)">✕</button>
        </div>
      </div>
      <div v-if="!filteredShopItems.length" class="gift-empty">没有找到相关商品</div>
    </template>
    <template v-else-if="activeTab === 'wishlist'">
      <div class="wishlist-head">
        <div>
          <span>WISHLIST</span>
          <strong>心愿单</strong>
          <small>用户和联系人都可以把商城里的物品加入各自的心愿单</small>
        </div>
        <div class="wishlist-head-actions">
          <button type="button" @click="makeTestWishAdd">让他挑一件</button>
          <button type="button" @click="activeTab = 'shop'">去商城</button>
        </div>
      </div>
      <div class="wishlist-subtabs">
        <button :class="{ active: wishlistOwnerTab === 'me' }" type="button" @click="wishlistOwnerTab = 'me'">我的心愿单 ({{ myWishlist.length }})</button>
        <button :class="{ active: wishlistOwnerTab === 'contact' }" type="button" @click="wishlistOwnerTab = 'contact'">联系人的心愿单 ({{ contactWishlist.length }})</button>
      </div>
      <div v-if="currentWishlist.length" class="mall-list">
        <div v-for="entry in currentWishlist" :key="entry.key" class="wish-item">
          <div class="wish-emoji" :style="{ background: colorOf(entry.cat) }">
            <SafeImage v-if="entry.img" :src="entry.img" alt="" class="gift-item-img" />
            <template v-else>{{ entry.emoji || '🎁' }}</template>
          </div>
          <div class="wish-info">
            <div class="wish-name">{{ entry.name }}</div>
            <div class="wish-price">{{ formatWishPrice(entry.price) }} · {{ entry.addedBy === 'contact' ? `${entry.addedByName || 'TA'} 加入` : '我加入' }}</div>
            <div class="wish-wish">{{ entry.source === 'wishlist' ? '我的心愿' : entry.cat }}{{ entry.wish ? ` · ${entry.wish}` : '' }}</div>
          </div>
          <div class="wishlist-actions">
            <button class="wish-act del" type="button" @click="removeUnifiedWish(entry)">移除</button>
            <button class="wish-act" type="button" @click="openGiftCheckout(entry)">送 TA</button>
          </div>
        </div>
      </div>
      <div v-else class="wish-empty">{{ wishlistOwnerTab === 'contact' ? '联系人的心愿单还是空的，点“让他挑一件”或等 TA 主动加入。' : '我的心愿单还是空的，去商城点“＋ 心愿单”添加吧。' }}</div>
    </template>
    <template v-else-if="activeTab === 'tickets'">
      <div class="wish-ticket-intro">
        <span>RECEIPT ARCHIVE</span>
        <strong>所有打印过的小票都收在这里</strong>
      </div>
      <div v-if="orders.length" class="wish-ticket-list">
        <button v-for="order in orders" :key="order.id" type="button" class="wish-ticket-card" @click="openReceipt(order)">
          <span class="wish-ticket-head"><b>我想要这个！</b><small>{{ order.no }}</small></span>
          <strong>{{ order.contactName }}</strong>
          <span>{{ itemsSummary(order) }}</span>
          <span class="wish-ticket-foot"><time>{{ formatWishDate(order.createdAt) }}</time><em>{{ statusLabel(order.status) }}</em></span>
        </button>
      </div>
      <div v-else class="wish-empty">票夹还是空的，心愿小票会收在这里。</div>
    </template>

    <template v-else-if="activeTab === 'giftbox'">
      <div class="giftbox-hero">
        <div class="giftbox-hero-title">心意柜</div>
        <div class="giftbox-hero-sub">收到的、送出的，每一件都留在这里</div>
        <div class="giftbox-stat-cards">
          <div class="giftbox-stat-card"><div class="giftbox-stat-ico">🎁</div><div class="giftbox-stat-num">{{ marketStats.in }}</div><div class="giftbox-stat-lbl">收到的</div></div>
          <div class="giftbox-stat-card"><div class="giftbox-stat-ico">💌</div><div class="giftbox-stat-num">{{ marketStats.out }}</div><div class="giftbox-stat-lbl">送出的</div></div>
          <div class="giftbox-stat-card"><div class="giftbox-stat-ico">🛍️</div><div class="giftbox-stat-num">{{ marketStats.self }}</div><div class="giftbox-stat-lbl">TA 自己买的</div></div>
        </div>
      </div>
      <div class="giftbox-tabs">
        <button class="gb-tab" :class="{ sel: boxTab === 'in' }" type="button" @click="boxTab = 'in'">TA 送我的</button>
        <button class="gb-tab" :class="{ sel: boxTab === 'out' }" type="button" @click="boxTab = 'out'">我送 TA 的</button>
        <button class="gb-tab" :class="{ sel: boxTab === 'self' }" type="button" @click="boxTab = 'self'">TA 自己买的</button>
      </div>
      <div class="mall-list giftbox-grid">
        <div v-for="entry in currentBoxList" :key="entry.id" class="giftbox-card">
          <div class="giftbox-card-top">
            <div class="giftbox-emoji" :style="{ background: colorOf(entry.cat) }">
              <SafeImage v-if="entry.img" :src="entry.img" alt="" class="giftbox-emoji-img" />
              <template v-else>{{ entry.emoji || '🎁' }}</template>
            </div>
          </div>
          <div class="giftbox-card-body">
            <div class="giftbox-name">{{ entry.name }}</div>
            <div class="giftbox-price">{{ formatWishPrice(entry.price) }}</div>
            <div class="giftbox-wish">“{{ entry.wish || '心意' }}”</div>
            <span v-if="entry.side === 'in' && !entry.claimed" class="giftbox-pending">待领取</span>
            <button v-if="entry.side === 'in' && !entry.claimed" class="giftbox-claim" type="button" @click="claimBoxGift(entry)">领取</button>
            <div class="giftbox-meta">{{ boxLabel(entry) }} · {{ formatBoxTime(entry.tm) }}</div>
          </div>
        </div>
        <div v-if="!currentBoxList.length" class="gift-empty">这里还没有礼物记录</div>
      </div>
    </template>
    <teleport to="body">
      <div v-if="itemEditorOpen" class="wish-layer" @click.self="closeItemEditor">
        <section class="wish-editor" role="dialog" aria-modal="true" aria-label="编辑愿望">
          <header><div><span>{{ editingItemId ? 'EDIT WISH' : 'NEW WISH' }}</span><strong>{{ editingItemId ? '编辑愿望' : '添加愿望' }}</strong></div><button type="button" aria-label="关闭" @click="closeItemEditor">×</button></header>
          <div class="wish-image-editor">
            <button type="button" class="wish-image-preview" :disabled="itemImageBusy" @click="chooseItemImage">
              <img v-if="!itemDraft.noImage && itemDraft.image" :src="itemDraft.image" alt="" />
              <span v-else>✦</span>
              <small>{{ itemImageBusy ? '处理中…' : '上传图片' }}</small>
            </button>
            <label class="wish-no-image"><input v-model="itemDraft.noImage" type="checkbox" />无图片</label>
            <input ref="imageInput" class="wish-hidden-file" type="file" accept="image/*" @change="onItemImage" />
          </div>
          <label class="wish-field"><span>物品名称</span><input v-model="itemDraft.name" type="text" maxlength="30" placeholder="例如：一枚戒指" /></label>
          <div class="wish-field-pair">
            <label class="wish-field"><span>价格</span><input v-model="itemDraft.price" type="number" min="0" step="0.01" placeholder="0 表示无价" /></label>
            <label class="wish-field"><span>每种限购</span><input v-model.number="itemDraft.limit" type="number" min="1" max="99" /></label>
          </div>
          <label class="wish-field"><span>专属联系人</span><select v-model="itemDraft.exclusiveContactId"><option value="">所有联系人都可以买</option><option v-for="contact in contacts" :key="contact.id" :value="contact.id">{{ contactLabel(contact) }}</option></select></label>
          <div class="wish-editor-actions">
            <button v-if="editingItemId" type="button" class="wish-danger" @click="deleteItem">删除</button>
            <span></span>
            <button type="button" class="wish-secondary" @click="closeItemEditor">取消</button>
            <button type="button" class="wish-primary" :disabled="itemImageBusy" @click="saveItem">保存</button>
          </div>
        </section>
      </div>

      <div v-if="receiptOpen && selectedOrder" class="wish-layer receipt-layer" @click.self="closeReceipt">
        <div class="wish-printer">
          <div class="wish-printer-slot"><span></span></div>
          <article :key="printSerial" class="wish-receipt">
            <header><strong>我想要这个！</strong><span>WISH RECEIPT</span></header>
            <div class="wish-receipt-meta"><span>单号 {{ selectedOrder.no }}</span><span>{{ formatWishDate(selectedOrder.createdAt) }}</span></div>
            <div class="wish-receipt-contact">来自：{{ selectedOrder.contactName }}</div>
            <div class="wish-receipt-lines">
              <div v-for="item in selectedOrder.items" :key="item.itemId + item.name">
                <span>{{ item.name }} × {{ item.qty }}<small v-if="item.price">{{ formatWishPrice(item.price * item.qty) }}</small></span>
                <b>{{ formatWishPrice(item.price * item.qty) }}</b>
              </div>
            </div>
            <div class="wish-receipt-total"><span>合计</span><strong>{{ formatWishPrice(selectedOrder.total) }}</strong></div>
            <div class="wish-receipt-status">{{ statusLabel(selectedOrder.status) }}</div>
            <div class="wish-receipt-actions">
              <template v-if="selectedOrder.status === 'pending'">
                <button type="button" class="wish-danger" @click="rejectOrder(selectedOrder)">拒绝</button>
                <button type="button" class="wish-primary" @click="acceptOrder(selectedOrder)">接受</button>
              </template>
              <template v-else-if="selectedOrder.status === 'accepted'">
                <button type="button" class="wish-secondary" @click="sendToChat(selectedOrder)">发到聊天</button>
                <button type="button" class="wish-primary" @click="finishOrder(selectedOrder)">完成</button>
              </template>
              <template v-else>
                <button v-if="selectedOrder.status === 'completed'" type="button" class="wish-secondary" @click="sendToChat(selectedOrder)">发到聊天</button>
                <button type="button" class="wish-primary" @click="closeReceipt">收好小票</button>
              </template>
            </div>
          </article>
        </div>
      </div>

      <div v-if="completionOpen" class="wish-layer" @click.self="completionOpen = false">
        <section class="wish-complete-dialog" role="dialog" aria-modal="true" aria-label="订单完成提示">
          <span class="wish-package-icon">✦</span>
          <strong>礼物正在打包中</strong>
          <p>{{ WISHLIST_COMPLETION_MESSAGE }}</p>
          <button type="button" class="wish-primary" @click="completionOpen = false">知道了</button>
        </section>
      </div>
      <div v-if="checkoutGift" class="market-sheet-backdrop" @click.self="closeCheckout">
        <section class="market-sheet mall-checkout-sheet" role="dialog" aria-modal="true" aria-label="送出礼物">
          <header class="market-sheet-head">
            <div class="market-sheet-title">{{ checkoutGift.emoji }} {{ checkoutGift.name }}</div>
            <button class="market-plain-close" type="button" aria-label="关闭" @click="closeCheckout">✕</button>
          </header>
          <div class="gift-panel-scroll gift-checkout-scroll">
            <div class="gb-preview" :style="{ background: `linear-gradient(160deg, ${colorOf(checkoutGift.cat)}, var(--theme-surface))` }">
              <div class="gb-emoji">
                <SafeImage v-if="checkoutGift.img" :src="checkoutGift.img" alt="" class="gb-emoji-img" />
                <template v-else>{{ checkoutGift.emoji || '🎁' }}</template>
              </div>
              <div class="gb-name">{{ checkoutGift.name }}</div>
              <div class="gb-price">{{ formatWishPrice(checkoutGift.price) }}</div>
              <div class="gb-desc">{{ checkoutGift.wish || '送给你' }}</div>
            </div>
            <label class="gb-field">
              <span>赠送给</span>
              <select v-model="checkoutRecipientId">
                <option v-for="contact in contacts" :key="contact.id" :value="contact.id">{{ contactLabel(contact) }}</option>
              </select>
            </label>
            <div class="gb-wish-row">
              <div class="gb-wish-label">写给 {{ checkoutRecipientName }} 的话</div>
              <textarea v-model="checkoutWish" class="gb-wish" placeholder="写一句心意" maxlength="60"></textarea>
            </div>
            <div class="gb-actions">
              <button class="gb-cancel" type="button" @click="closeCheckout">取消</button>
              <button class="gb-wishbtn" type="button" @click="toggleCheckoutWishlist">{{ marketGiftInWishlist(checkoutGift) ? '✓ 已在心愿单' : '♡ 加入心愿单' }}</button>
              <button class="gb-ok" type="button" @click="sendCheckoutGift">送给 {{ checkoutRecipientName }}</button>
            </div>
            <div class="gb-tiny">送出后会直接同步到聊天和心意柜。</div>
          </div>
        </section>
      </div>

      <div v-if="goodEditorOpen" class="market-sheet-backdrop" @click.self="closeGoodEditor">
        <section class="market-sheet mall-editor-sheet" role="dialog" aria-modal="true" aria-label="编辑商品">
          <header class="market-sheet-head">
            <div class="market-sheet-title">{{ editingMarketGoodId ? '编辑商品' : '上传商品' }}</div>
            <button class="market-plain-close" type="button" aria-label="关闭" @click="closeGoodEditor">✕</button>
          </header>
          <div class="gift-panel-scroll gm-form">
            <div class="gm-row">
              <label>商品名称</label>
              <input v-model="goodDraft.name" class="gm-input" type="text" maxlength="40" placeholder="例如：一颗小星星" />
            </div>
            <div class="gm-grid-two">
              <div class="gm-row">
                <label>表情</label>
                <input v-model="goodDraft.emoji" class="gm-input" type="text" maxlength="8" placeholder="🎁" />
              </div>
              <div class="gm-row">
                <label>价格</label>
                <input v-model="goodDraft.price" class="gm-input" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" />
              </div>
            </div>
            <div class="gm-row">
              <label>分类</label>
              <select v-model="goodDraft.cat" class="gm-input">
                <option v-for="category in MARKET_CATEGORIES" :key="category" :value="category">{{ category }}</option>
              </select>
            </div>
            <div class="gm-row">
              <label>商品图片（可选）</label>
              <div class="gm-img-row">
                <div class="gm-img-prev">
                  <img v-if="goodDraft.img" :src="goodDraft.img" alt="" />
                  <template v-else>{{ goodDraft.emoji || '🎁' }}</template>
                </div>
                <button class="gm-img-btn" type="button" @click="pickGoodImage">选择图片</button>
                <button v-if="goodDraft.img" class="gm-img-btn" type="button" @click="goodDraft.img = ''">清除</button>
              </div>
              <input ref="goodImageInput" class="market-hidden-input" type="file" accept="image/*" @change="onGoodImage" />
            </div>
            <div class="gm-row">
              <label>商品留言</label>
              <textarea v-model="goodDraft.wish" class="gm-input" maxlength="80" placeholder="送给你"></textarea>
            </div>
            <button class="rp-send" type="button" @click="saveGood">保存商品</button>
          </div>
        </section>
      </div>
    </teleport>
  </section>
</template>

<style scoped>
.wish-app{max-width:760px;margin:0 auto;padding:0 12px 34px;color:var(--theme-text);position:relative}
.wish-app-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:4px 0 12px}
.wish-kicker{color:var(--theme-muted);font-size:8px;font-weight:800;letter-spacing:.18em}
.wish-app-head h1{margin:2px 0 3px;color:var(--theme-text-strong);font-size:20px;line-height:1.1}
.wish-app-head p{margin:0;color:var(--theme-muted);font-size:9.5px}
.wish-notice{padding:8px 11px;margin-bottom:10px;border-radius:11px;background:var(--theme-soft);color:var(--theme-primary);font-size:10px;font-weight:700}
.wish-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin-bottom:11px}
.wish-summary div{padding:9px 10px;border:1px solid var(--theme-border-soft);border-radius:12px;background:var(--theme-surface);display:flex;flex-direction:column;gap:2px}
.wish-summary span{color:var(--theme-muted);font-size:8.5px}.wish-summary strong{color:var(--theme-text-strong);font-size:17px}
.wish-item-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
.wish-item-card{position:relative;min-width:0;padding:0;border:1px solid var(--theme-border-soft);border-radius:15px;background:var(--theme-surface);color:var(--theme-text);text-align:left;overflow:hidden;cursor:pointer}
.wish-item-image{display:grid;place-items:center;width:100%;aspect-ratio:1.55;background:var(--theme-soft);overflow:hidden}
.wish-item-image img{width:100%;height:100%;object-fit:cover;display:block}
.wish-item-placeholder{display:grid;place-items:center;width:42px;height:42px;border-radius:50%;background:var(--theme-surface);color:var(--theme-primary);font-size:20px}
.wish-item-copy{display:flex;flex-direction:column;gap:3px;padding:8px 9px 9px;min-width:0}
.wish-item-copy strong{overflow:hidden;color:var(--theme-text-strong);font-size:11px;line-height:1.25;text-overflow:ellipsis;white-space:nowrap}
.wish-item-copy small{overflow:hidden;color:var(--theme-muted);font-size:8.5px;text-overflow:ellipsis;white-space:nowrap}
.wish-item-copy em{align-self:flex-start;padding:2px 5px;border-radius:5px;background:var(--theme-soft);color:var(--theme-primary);font-size:7.5px;font-style:normal;font-weight:800}
.wish-edit-mark{position:absolute;top:6px;right:6px;padding:3px 6px;border-radius:6px;background:rgba(255,255,255,.82);color:var(--theme-primary);font-size:7.5px;font-weight:800;pointer-events:none}
.wish-add-card{min-height:150px;padding:14px;border:1px dashed var(--theme-border);border-radius:15px;background:transparent;color:var(--theme-text);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;cursor:pointer}
.wish-add-card span{color:var(--theme-primary);font-size:26px;line-height:1}.wish-add-card strong{font-size:11px}.wish-add-card small{color:var(--theme-muted);font-size:8px;text-align:center}
.wish-filter-row{display:flex;gap:5px;overflow-x:auto;padding-bottom:8px}
.wish-filter-row button{flex:none;padding:7px 10px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-surface);color:var(--theme-muted);font-size:9px;font-weight:700;cursor:pointer}
.wish-filter-row button.active{background:var(--theme-primary);color:var(--theme-inverse);border-color:var(--theme-primary)}
.wish-order-list{display:flex;flex-direction:column;gap:9px}
.wish-order-card{padding:11px;border:1px solid var(--theme-border-soft);border-radius:15px;background:var(--theme-surface)}
.wish-order-card>header{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
.wish-order-card>header div{display:flex;flex-direction:column;gap:2px;min-width:0}.wish-order-card>header span{color:var(--theme-muted);font-size:8px}.wish-order-card>header strong{color:var(--theme-text-strong);font-size:11px}
.wish-order-card>p{margin:9px 0 7px;color:var(--theme-text);font-size:10px;line-height:1.55}
.wish-status{flex:none;padding:3px 6px;border-radius:6px;background:var(--theme-soft);color:var(--theme-primary);font-size:7.5px}.wish-status.accepted{color:#8d6a20}.wish-status.completed{color:#3f7a52}.wish-status.rejected{color:#a85555}
.wish-order-meta{display:flex;align-items:center;justify-content:space-between;color:var(--theme-muted);font-size:8.5px}.wish-order-meta strong{color:var(--theme-text-strong);font-size:12px}
.wish-order-actions{display:flex;flex-wrap:wrap;gap:5px;margin-top:9px;padding-top:8px;border-top:1px solid var(--theme-border-soft)}
.wish-order-actions button,.wish-editor-actions button,.wish-receipt-actions button,.wish-complete-dialog button{min-height:29px;padding:6px 10px;border:0;border-radius:8px;font-size:9px;font-weight:800;cursor:pointer}
.wish-primary{background:var(--theme-primary);color:var(--theme-inverse)}.wish-secondary{background:var(--theme-soft);color:var(--theme-text)}.wish-danger{background:var(--theme-danger-surface,var(--theme-soft));color:var(--theme-accent-warm,#a85555)}
.wish-ticket-intro{padding:11px;margin-bottom:9px;border:1px solid var(--theme-border-soft);border-radius:14px;background:var(--theme-surface);display:flex;flex-direction:column;gap:3px}.wish-ticket-intro span{color:var(--theme-muted);font-size:7px;letter-spacing:.16em}.wish-ticket-intro strong{font-size:11px}
.wish-ticket-list{display:flex;flex-direction:column;gap:9px}
.wish-ticket-card{width:100%;padding:11px;border:1px solid var(--theme-border-soft);border-radius:15px;background:var(--theme-surface);color:var(--theme-text);text-align:left;display:flex;flex-direction:column;gap:6px;cursor:pointer}
.wish-ticket-head,.wish-ticket-foot{display:flex;justify-content:space-between;gap:6px;color:var(--theme-muted);font-size:7.5px}.wish-ticket-head b{color:var(--theme-primary);font-size:8.5px}.wish-ticket-card>strong{font-size:10px}.wish-ticket-card>span:not(.wish-ticket-head):not(.wish-ticket-foot){color:var(--theme-text);font-size:8.5px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.wish-ticket-foot em{font-style:normal}.wish-ticket-foot time{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wish-empty{padding:34px 12px;color:var(--theme-muted);font-size:10px;text-align:center;border:1px dashed var(--theme-border-soft);border-radius:14px}
.wish-layer{position:fixed;inset:0;z-index:280;display:grid;place-items:center;padding:14px max(10px,env(safe-area-inset-right)) 14px max(10px,env(safe-area-inset-left));background:rgba(var(--theme-overlay-rgb),.38);-webkit-backdrop-filter:blur(7px);backdrop-filter:blur(7px);overflow:auto;overscroll-behavior:contain}
.wish-editor{width:min(400px,100%);max-height:calc(100dvh - 28px);overflow-y:auto;padding:12px;border:1px solid var(--theme-border);border-radius:17px;background:var(--theme-surface);display:flex;flex-direction:column;gap:9px;box-sizing:border-box}
.wish-editor>header{display:flex;justify-content:space-between;align-items:flex-start}.wish-editor>header div{display:flex;flex-direction:column;gap:2px}.wish-editor>header span{color:var(--theme-muted);font-size:7px;letter-spacing:.15em}.wish-editor>header strong{color:var(--theme-text-strong);font-size:13px}.wish-editor>header button{border:0;background:transparent;color:var(--theme-muted);font-size:18px;cursor:pointer}
.wish-image-editor{display:flex;align-items:center;gap:10px}.wish-image-preview{position:relative;width:84px;height:84px;padding:0;border:1px solid var(--theme-border-soft);border-radius:13px;background:var(--theme-soft);color:var(--theme-primary);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;overflow:hidden;cursor:pointer}.wish-image-preview img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.wish-image-preview span{font-size:24px}.wish-image-preview small{position:relative;z-index:1;padding:2px 4px;border-radius:5px;background:rgba(255,255,255,.8);color:#555;font-size:7px}.wish-no-image{display:flex;align-items:center;gap:6px;color:var(--theme-text);font-size:9px}.wish-no-image input{accent-color:var(--theme-primary)}.wish-hidden-file{display:none}
.wish-field{display:flex;flex-direction:column;gap:4px}.wish-field span{color:var(--theme-muted);font-size:8px;font-weight:700}.wish-field input,.wish-field select{width:100%;box-sizing:border-box;padding:8px;border:1px solid var(--theme-border-soft);border-radius:8px;background:var(--theme-soft);color:var(--theme-text);font:inherit;font-size:10px}.wish-field-pair{display:grid;grid-template-columns:1fr 1fr;gap:8px}.wish-editor-actions{display:grid;grid-template-columns:auto 1fr auto auto;gap:5px;padding-top:4px}
.receipt-layer{align-items:start;padding-top:max(18px,env(safe-area-inset-top))}
.wish-printer{position:relative;width:min(360px,100%);margin:auto;padding-top:22px}
.wish-printer-slot{position:relative;z-index:2;height:22px;border-radius:8px 8px 3px 3px;background:color-mix(in srgb,var(--theme-text-strong) 82%,#111);box-shadow:inset 0 -5px 0 rgba(0,0,0,.28)}
.wish-printer-slot span{position:absolute;left:18px;right:18px;bottom:5px;height:3px;border-radius:2px;background:rgba(255,255,255,.45)}
.wish-receipt{position:relative;z-index:1;margin:-3px 7px 0;padding:16px 15px 19px;background:#fffef9;color:#292d31;font-family:'Courier New','Microsoft YaHei',monospace;box-shadow:0 12px 30px rgba(0,0,0,.18);animation:receiptPrint .85s steps(14,end) both,receiptTear .5s .88s cubic-bezier(.2,.7,.2,1) both}
.wish-receipt::after{content:'';position:absolute;right:0;bottom:-7px;left:0;height:8px;background:#fffef9;clip-path:polygon(0 0,100% 0,100% 25%,96% 82%,92% 23%,88% 76%,84% 20%,80% 78%,76% 26%,72% 86%,68% 28%,64% 74%,60% 22%,56% 84%,52% 25%,48% 76%,44% 20%,40% 82%,36% 26%,32% 78%,28% 24%,24% 86%,20% 28%,16% 74%,12% 22%,8% 84%,4% 27%,0 75%);filter:drop-shadow(0 3px 2px rgba(0,0,0,.08));pointer-events:none}
@keyframes receiptPrint{0%{clip-path:inset(0 0 100% 0);transform:translateY(-16px)}70%{clip-path:inset(0 0 8% 0);transform:translateY(2px)}100%{clip-path:inset(0);transform:translateY(0)}}
@keyframes receiptTear{0%{transform:translateY(0) rotate(0)}42%{transform:translateY(-2px) rotate(-.18deg)}100%{transform:translateY(8px) rotate(.5deg)}}
.wish-receipt>header{display:flex;align-items:baseline;justify-content:space-between;gap:10px;padding-bottom:8px;border-bottom:2px dashed #b8b1a7}.wish-receipt>header strong{font-size:16px;letter-spacing:.06em}.wish-receipt>header span{font-size:7px;letter-spacing:.18em;color:#756f67}.wish-receipt-meta,.wish-receipt-contact{display:flex;justify-content:space-between;gap:8px;margin-top:8px;color:#68625b;font-size:8.5px}.wish-receipt-contact{justify-content:flex-start;padding-bottom:8px;border-bottom:1px dashed #c8c1b8}
.wish-receipt-lines{display:flex;flex-direction:column;gap:7px;padding:10px 0;border-bottom:1px dashed #c8c1b8}.wish-receipt-lines>div{display:flex;justify-content:space-between;gap:10px;font-size:10px;line-height:1.35}.wish-receipt-lines>div>span{display:flex;flex-direction:column;gap:1px}.wish-receipt-lines small{font-size:7.5px;color:#8c857c}.wish-receipt-lines b{white-space:nowrap}
.wish-receipt-total{display:flex;justify-content:space-between;padding:10px 0 5px;font-size:12px}.wish-receipt-total strong{font-size:16px}.wish-receipt-status{text-align:center;margin:7px auto 10px;padding:5px 12px;border:2px solid #8c7668;color:#765f51;font-size:10px;font-weight:800;letter-spacing:.16em}
.wish-receipt-actions{display:flex;justify-content:flex-end;gap:6px;flex-wrap:wrap}
.wish-complete-dialog{width:min(390px,100%);padding:18px;border:1px solid var(--theme-border);border-radius:18px;background:var(--theme-surface);display:flex;flex-direction:column;align-items:center;text-align:center;gap:9px}.wish-package-icon{width:54px;height:54px;border-radius:50%;background:var(--theme-soft);color:var(--theme-primary);display:grid;place-items:center;font-size:26px}.wish-complete-dialog strong{color:var(--theme-text-strong);font-size:15px}.wish-complete-dialog p{margin:0;color:var(--theme-text);font-size:10px;line-height:1.75;text-align:left}
@media(prefers-reduced-motion:reduce){.wish-receipt{animation:none}.wish-layer{backdrop-filter:none}}
.wish-top-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;margin:0 0 12px;padding:4px;border:1px solid var(--theme-border-soft);border-radius:14px;background:var(--theme-surface)}
.wish-top-tabs button{padding:9px 4px;border:0;border-radius:10px;background:transparent;color:var(--theme-muted);font:inherit;font-size:11px;font-weight:800;cursor:pointer}
.wish-top-tabs button.active{background:var(--theme-primary);color:var(--theme-inverse)}
.wish-shop-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin:2px 0 6px}
.wish-shop-copy{display:flex;flex-direction:column;gap:2px;min-width:0}
.wish-shop-copy>span{color:var(--theme-muted);font-size:7px;letter-spacing:.16em}
.wish-shop-copy>strong{color:var(--theme-text-strong);font-size:15px}
.wish-shop-copy>small{color:var(--theme-muted);font-size:8.5px;line-height:1.45}
.wish-shop-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:5px}
.wish-shop-actions button{padding:6px 9px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-surface);color:var(--theme-text);font:inherit;font-size:8.5px;font-weight:700;cursor:pointer}
.wish-shop-actions button.primary{border-color:var(--theme-primary);background:var(--theme-primary);color:var(--theme-inverse)}
.wish-app .market-cats{padding:8px 0 4px}
.wish-app .market-search-row{padding:6px 0 2px}
.wish-market-grid{padding:8px 0 4px}
.wish-source-badge{display:inline-block;margin-top:4px;padding:2px 7px;border-radius:999px;background:var(--theme-soft);color:var(--theme-primary);font-size:8px;font-weight:800}
.gift-wishlist-btn{display:inline-flex;align-items:center;justify-content:center;margin-top:6px;padding:4px 9px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-surface);color:var(--theme-muted);font:inherit;font-size:8.5px;font-weight:800;cursor:pointer}
.gift-wishlist-btn.added{border-color:var(--theme-primary);background:var(--theme-primary);color:var(--theme-inverse)}
.wishlist-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin:2px 0 10px}
.wishlist-head>div:first-child{display:flex;flex-direction:column;gap:2px;min-width:0}
.wishlist-head span{color:var(--theme-muted);font-size:7px;letter-spacing:.16em}
.wishlist-head strong{color:var(--theme-text-strong);font-size:15px}
.wishlist-head small{color:var(--theme-muted);font-size:8.5px;line-height:1.45}
.wishlist-head-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:5px}
.wishlist-head-actions button{padding:6px 9px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-surface);color:var(--theme-text);font:inherit;font-size:8.5px;font-weight:700;cursor:pointer}
.wishlist-actions{display:flex;flex-direction:column;gap:5px;flex:none}
.wishlist-subtabs{display:flex;gap:7px;margin:0 0 10px}
.wishlist-subtabs button{flex:1;min-width:0;padding:9px 6px;border:0;border-radius:999px;background:var(--theme-soft);color:var(--theme-muted);font:inherit;font-size:10.5px;font-weight:800;cursor:pointer}
.wishlist-subtabs button.active{background:var(--theme-primary);color:var(--theme-inverse)}
</style>
