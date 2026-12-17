<script setup>
import { computed, ref, watch } from 'vue'
import SafeImage from './SafeImage.vue'
import {
  MARKET_CATEGORIES,
  MARKET_CATEGORY_COLORS,
  MARKET_CATEGORY_ICONS,
  addMarketWishlist,
  isInMarketWishlist,
  marketCatalog,
  removeMarketWishlist,
} from '../market-store'

const props = defineProps({
  open: Boolean,
  contactName: { type: String, default: 'TA' },
  isGroup: Boolean,
  recipients: { type: Array, default: () => [] },
})
const emit = defineEmits(['close', 'send'])

const activeCategory = ref('全部')
const useSearch = ref(false)
const searchText = ref('')
const selectedGift = ref(null)
const wishText = ref('')
const selectedRecipientId = ref('')
const view = ref('market')

const categories = computed(() => ['全部', ...MARKET_CATEGORIES])
const partnerLabel = computed(() => props.contactName || 'TA')
const selectedRecipient = computed(() =>
  props.recipients.find((item) => item.id === selectedRecipientId.value) || props.recipients[0] || null
)
const recipientName = computed(() => props.isGroup ? (selectedRecipient.value?.name || 'TA') : partnerLabel.value)
const filteredGifts = computed(() => {
  const keyword = searchText.value.trim().toLowerCase()
  return marketCatalog.value.filter((gift) => {
    if (keyword) {
      return `${gift.name} ${gift.wish} ${gift.cat}`.toLowerCase().includes(keyword)
    }
    return activeCategory.value === '全部' || gift.cat === activeCategory.value
  })
})
function isInWishlist(gift) {
  return isInMarketWishlist(gift)
}
const selectedInWishlist = computed(() => isInWishlist(selectedGift.value))

function colorOf(category) {
  return MARKET_CATEGORY_COLORS[category] || '#f2f2f5'
}
function iconOf(category) {
  return category === '全部' ? '🎁' : (MARKET_CATEGORY_ICONS[category] || '🎁')
}
function resetPanel() {
  activeCategory.value = '全部'
  useSearch.value = false
  searchText.value = ''
  selectedGift.value = null
  wishText.value = ''
  selectedRecipientId.value = props.recipients[0]?.id || ''
  view.value = 'market'
}
function pickGift(gift) {
  selectedGift.value = gift
  wishText.value = gift.wish || '心意'
  view.value = 'checkout'
}
function backToMarket() {
  view.value = 'market'
  selectedGift.value = null
}
function toggleWishlist() {
  const gift = selectedGift.value
  if (!gift) return
  if (isInWishlist(gift)) {
    removeMarketWishlist(gift)
    return
  }
  addMarketWishlist({ ...gift, source: 'market' })
}
function submitGift() {
  if (!selectedGift.value) return
  if (props.isGroup && !selectedRecipient.value) return
  emit('send', {
    gift: { ...selectedGift.value },
    wish: wishText.value.trim() || selectedGift.value.wish || '心意',
    recipientId: props.isGroup ? selectedRecipient.value?.id || '' : '',
    recipientName: props.isGroup ? selectedRecipient.value?.name || '' : partnerLabel.value,
  })
}

watch(() => props.open, (open) => {
  if (open) resetPanel()
})
watch(() => props.recipients, () => {
  if (props.open && !selectedRecipientId.value) selectedRecipientId.value = props.recipients[0]?.id || ''
}, { deep: true })
</script>

<template>
  <teleport to="body">
    <transition name="market-fade">
      <div v-if="open" class="market-sheet-backdrop gift-panel-backdrop" @click.self="emit('close')">
        <section class="market-sheet gift-market-sheet" role="dialog" aria-modal="true" :aria-label="`心意集市 · ${partnerLabel}`">
          <header class="market-sheet-head">
            <div class="market-sheet-title">
              <template v-if="view === 'checkout'">心意集市 · <b>{{ selectedGift?.name }}</b></template>
              <template v-else>心意集市 · <b>{{ partnerLabel }}</b></template>
            </div>
            <div class="market-sheet-head-actions">
              <button v-if="view === 'checkout'" class="market-text-btn" type="button" @click="backToMarket">返回</button>
              <button class="market-plain-close" type="button" aria-label="关闭" @click="emit('close')">✕</button>
            </div>
          </header>

          <template v-if="view === 'market'">
            <div class="gift-cats" role="tablist" aria-label="商品分类">
              <button
                v-for="category in categories"
                :key="category"
                class="gift-cat"
                :class="{ sel: activeCategory === category && !searchText.trim() }"
                type="button"
                @click="activeCategory = category; searchText = ''; useSearch = false"
              >{{ category }}</button>
            </div>
            <div class="gift-search-row">
              <button class="gift-search-toggle" type="button" @click="useSearch = !useSearch">
                {{ useSearch ? '收起搜索' : '搜索商品' }}
              </button>
              <div v-if="useSearch" class="gift-search-field">
                <input v-model="searchText" type="search" maxlength="20" placeholder="搜名称、分类或留言" />
                <button v-if="searchText" type="button" aria-label="清空搜索" @click="searchText = ''">✕</button>
              </div>
            </div>
            <div class="gift-panel-scroll">
              <div class="gift-grid">
                <button
                  v-for="gift in filteredGifts"
                  :key="gift.id"
                  class="gift-item"
                  type="button"
                  :style="{ '--gift-cat-color': colorOf(gift.cat) }"
                  @click="pickGift(gift)"
                >
                  <span class="gift-item-top" :style="{ background: `linear-gradient(160deg, ${colorOf(gift.cat)}, var(--theme-surface))` }">
                    <span class="gift-item-emoji">
                      <SafeImage v-if="gift.img" :src="gift.img" alt="" class="gift-item-img" />
                      <template v-else>{{ gift.emoji || '🎁' }}</template>
                    </span>
                  </span>
                  <span class="gift-item-body">
                    <span class="gift-item-name">{{ gift.name }}</span>
                    <span class="gift-item-price">¥{{ Number(gift.price || 0).toFixed(2) }}</span>
                  </span>
                  <span v-if="isInWishlist(gift)" class="gift-wish-badge">已许愿</span>
                </button>
              </div>
              <div v-if="!filteredGifts.length" class="gift-empty">没有找到相关商品</div>
            </div>
          </template>

          <template v-else-if="selectedGift">
            <div class="gift-panel-scroll gift-checkout-scroll">
              <div class="gb-preview" :style="{ background: `linear-gradient(160deg, ${colorOf(selectedGift.cat)}, var(--theme-surface))` }">
                <div class="gb-emoji">
                  <SafeImage v-if="selectedGift.img" :src="selectedGift.img" alt="" class="gb-emoji-img" />
                  <template v-else>{{ selectedGift.emoji || '🎁' }}</template>
                </div>
                <div class="gb-name">{{ selectedGift.name }}</div>
                <div class="gb-price">¥{{ Number(selectedGift.price || 0).toFixed(2) }}</div>
                <div class="gb-desc">{{ selectedGift.wish || '送给你' }}</div>
              </div>

              <label v-if="isGroup" class="gb-field">
                <span>赠送给</span>
                <select v-model="selectedRecipientId">
                  <option v-for="member in recipients" :key="member.id" :value="member.id">{{ member.name }}</option>
                </select>
              </label>

              <div class="gb-wish-row">
                <div class="gb-wish-label">写给 {{ recipientName }} 的话</div>
                <textarea v-model="wishText" class="gb-wish" placeholder="写一句心意" maxlength="60"></textarea>
              </div>

              <div class="gb-actions">
                <button class="gb-cancel" type="button" @click="backToMarket">取消</button>
                <button class="gb-wishbtn" type="button" @click="toggleWishlist">
                  {{ selectedInWishlist ? '✓ 已在心愿单' : '♡ 加入心愿单' }}
                </button>
                <button class="gb-ok" type="button" @click="submitGift">送给 {{ recipientName }}</button>
              </div>
              <div class="gb-tiny">加入心愿单只是许愿；送出后礼物会同步到聊天和「我想要这个！」的心意柜。</div>
            </div>
          </template>
        </section>
      </div>
    </transition>
  </teleport>
</template>