<script setup>
import { computed, ref } from 'vue'
import { chatState, contactById, contactDisplayName, primaryContact } from '../chat'
import { CONTACT_AUTO_DEFAULTS, settings } from '../settings'
import { addUserLetter, deleteLetter, lettersForTab, mailboxState, refreshMailboxSchedules, toggleLetterFavorite } from '../mailbox'
import StickerPickerDialog from '../components/StickerPickerDialog.vue'

const tabs = [
  { id: 'incoming', label: '来信' },
  { id: 'replies', label: '回信' },
  { id: 'sent', label: '寄信' },
  { id: 'favorites', label: '收藏' },
]
const activeTab = ref('incoming')
const composerOpen = ref(false)
const replyPageOpen = ref(false)
const composeKind = ref('sent')
const composeContactId = ref('')
const replyTarget = ref(null)
const draft = ref('')
const replyAttachments = ref([])
const replyStickerOpen = ref(false)
const replyImageInput = ref(null)
const status = ref('')
const openedLetter = ref(null)
let statusTimer = null
const contacts = computed(() => chatState.contacts)
const letters = computed(() => lettersForTab(activeTab.value))
const mailboxSettingsOpen = ref(false)
const letterStatsOpen = ref(false)
const mailboxSettingsContactId = ref('')
const mailboxSettingsDraft = ref({})

const letterStats = computed(() => {
  const all = mailboxState.letters || []
  const incoming = all.filter((letter) => letter.direction === 'incoming' && !letter.replyToId)
  const replies = all.filter((letter) => letter.direction === 'incoming' && letter.replyToId)
  const sent = all.filter((letter) => letter.direction === 'me')
  const receivedChars = [...incoming, ...replies].reduce((sum, letter) => sum + String(letter.body || '').length, 0)
  const sentChars = sent.reduce((sum, letter) => sum + String(letter.body || '').length, 0)
  const byContact = new Map()
  for (const letter of all) {
    const id = letter.contactId || ''
    const row = byContact.get(id) || { id, name: contactName(id), sent: 0, received: 0, replies: 0, chars: 0 }
    if (letter.direction === 'me') row.sent += 1
    else if (letter.replyToId) row.replies += 1
    else row.received += 1
    row.chars += String(letter.body || '').length
    byContact.set(id, row)
  }
  const dates = all.map((letter) => Number(letter.createdAt) || 0).filter(Boolean)
  return {
    total: all.length,
    incoming: incoming.length,
    replies: replies.length,
    sent: sent.length,
    favorites: all.filter((letter) => letter.favorite).length,
    receivedChars,
    sentChars,
    averageReceived: incoming.length + replies.length ? Math.round(receivedChars / (incoming.length + replies.length)) : 0,
    firstAt: dates.length ? Math.min(...dates) : 0,
    lastAt: dates.length ? Math.max(...dates) : 0,
    byContact: [...byContact.values()].sort((a, b) => (b.sent + b.received + b.replies) - (a.sent + a.received + a.replies)),
  }
})

function autoForMailboxContact(contactId) {
  return { ...CONTACT_AUTO_DEFAULTS, ...(settings.contactAutoSettings?.[contactId] || {}) }
}

function openMailboxSettings() {
  const id = mailboxSettingsContactId.value || primaryContact()?.id || contacts.value[0]?.id || ''
  mailboxSettingsContactId.value = id
  const auto = autoForMailboxContact(id)
  mailboxSettingsDraft.value = {
    proactiveLettersEnabled: settings.proactiveLettersEnabled,
    mailboxNotifications: settings.mailboxNotifications,
    letterDailyMax: auto.letterDailyMax,
    letterCardMin: auto.letterCardMin,
    letterCardMax: auto.letterCardMax,
    letterDictionaryEnabled: auto.letterDictionaryEnabled,
    letterWriteChance: auto.letterWriteChance,
    letterWriteChanceRandom: auto.letterWriteChanceRandom,
    letterWriteMinInterval: auto.letterWriteMinInterval,
    letterWriteMaxInterval: auto.letterWriteMaxInterval,
    letterReplyChance: auto.letterReplyChance,
    letterReplyChanceRandom: auto.letterReplyChanceRandom,
    letterReplyMin: settings.letterReplyMin,
    letterReplyMax: settings.letterReplyMax,
    letterStickerChance: auto.letterStickerChance,
    letterPhotoChance: auto.letterPhotoChance,
  }
  mailboxSettingsOpen.value = true
}

function switchMailboxSettingsContact(contactId) {
  if (!contactId || contactId === mailboxSettingsContactId.value) return
  mailboxSettingsContactId.value = contactId
  const auto = autoForMailboxContact(contactId)
  mailboxSettingsDraft.value = {
    ...mailboxSettingsDraft.value,
    letterDailyMax: auto.letterDailyMax,
    letterCardMin: auto.letterCardMin,
    letterCardMax: auto.letterCardMax,
    letterDictionaryEnabled: auto.letterDictionaryEnabled,
    letterWriteChance: auto.letterWriteChance,
    letterWriteChanceRandom: auto.letterWriteChanceRandom,
    letterWriteMinInterval: auto.letterWriteMinInterval,
    letterWriteMaxInterval: auto.letterWriteMaxInterval,
    letterReplyChance: auto.letterReplyChance,
    letterReplyChanceRandom: auto.letterReplyChanceRandom,
    letterStickerChance: auto.letterStickerChance,
    letterPhotoChance: auto.letterPhotoChance,
  }
}

function saveMailboxSettings() {
  const id = mailboxSettingsContactId.value
  if (!id) return
  const draft = mailboxSettingsDraft.value
  const number = (value, min, max, fallback) => {
    const n = Math.round(Number(value))
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback
  }
  let minInterval = number(draft.letterWriteMinInterval, 1, 1440, 120)
  let maxInterval = number(draft.letterWriteMaxInterval, 1, 1440, minInterval)
  if (maxInterval < minInterval) maxInterval = minInterval
  let cardMin = number(draft.letterCardMin, 1, 50, 1)
  let cardMax = number(draft.letterCardMax, 1, 50, 25)
  if (cardMax < cardMin) cardMax = cardMin
  let replyMin = number(draft.letterReplyMin, 1, 1440, 1)
  let replyMax = number(draft.letterReplyMax, 1, 1440, replyMin)
  if (replyMax < replyMin) replyMax = replyMin
  const existing = settings.contactAutoSettings?.[id] || {}
  if (!settings.contactAutoSettings) settings.contactAutoSettings = {}
  settings.contactAutoSettings[id] = {
    ...existing,
    letterDailyMax: number(draft.letterDailyMax, 0, 99, 1),
    letterCardMin: cardMin,
    letterCardMax: cardMax,
    letterDictionaryEnabled: !!draft.letterDictionaryEnabled,
    letterWriteChance: number(draft.letterWriteChance, 0, 100, 100),
    letterWriteChanceRandom: !!draft.letterWriteChanceRandom,
    letterWriteMinInterval: minInterval,
    letterWriteMaxInterval: maxInterval,
    letterReplyChance: number(draft.letterReplyChance, 0, 100, 100),
    letterReplyChanceRandom: !!draft.letterReplyChanceRandom,
    letterStickerChance: number(draft.letterStickerChance, 0, 100, 10),
    letterPhotoChance: number(draft.letterPhotoChance, 0, 100, 5),
  }
  settings.proactiveLettersEnabled = !!draft.proactiveLettersEnabled
  settings.mailboxNotifications = !!draft.mailboxNotifications
  settings.letterReplyMin = replyMin
  settings.letterReplyMax = replyMax
  refreshMailboxSchedules(true)
  mailboxSettingsOpen.value = false
  showStatus('信箱设置已保存，并已重排来信时间')
}

function senderAvatarImageOf(letter) {
  if (letter?.direction === 'me') return letter.senderAvatarImage || settings.anniversaryAvatarB || ''
  return letter?.contactAvatarImage || letter?.senderAvatarImage || ''
}
function senderAvatarOf(letter) {
  if (letter?.direction === 'me') return letter.senderAvatar || String(settings.userName || '我').slice(0, 1)
  return letter?.contactAvatar || letter?.senderAvatar || '信'
}
function senderColorOf(letter) {
  if (letter?.direction === 'me') return letter.senderColor || 'var(--theme-primary)'
  return letter?.contactColor || letter?.senderColor || 'var(--theme-primary)'
}
function contactName(contactId) {
  return contactDisplayName(chatState.contacts.find((item) => item.id === contactId)) || 'TA'
}
function tabCount(id) {
  return lettersForTab(id).length
}
function openComposer(kind, target = null) {
  composeKind.value = kind
  replyTarget.value = target
  composeContactId.value = target?.contactId || primaryContact()?.id || ''
  draft.value = ''
  replyAttachments.value = []
  replyStickerOpen.value = false
  if (kind === 'reply' && target) {
    openedLetter.value = null
    composerOpen.value = false
    replyPageOpen.value = true
    return
  }
  replyPageOpen.value = false
  composerOpen.value = true
}
function closeComposer() {
  composerOpen.value = false
  replyPageOpen.value = false
  replyStickerOpen.value = false
  replyTarget.value = null
  composeContactId.value = ''
  draft.value = ''
  replyAttachments.value = []
}

function attachmentsOf(letter) {
  return Array.isArray(letter?.attachments) ? letter.attachments.filter((item) => item?.src) : []
}
function letterPreview(letter) {
  const text = excerpt(letter?.body)
  if (text) return text
  const attachments = attachmentsOf(letter)
  if (!attachments.length) return '（空信）'
  return attachments.map((item) => item.kind === 'sticker' ? '[表情包]' : '[图片]').join(' ')
}
function addReplyAttachment(item) {
  if (!item?.src || replyAttachments.value.length >= 9) return
  replyAttachments.value.push({
    id: 'mail-att-' + Date.now() + Math.random().toString(36).slice(2, 6),
    kind: item.kind === 'sticker' ? 'sticker' : 'image',
    src: item.src,
  })
}
function addReplySticker(src) {
  addReplyAttachment({ kind: 'sticker', src })
}
function removeReplyAttachment(id) {
  replyAttachments.value = replyAttachments.value.filter((item) => item.id !== id)
}
function chooseReplyImage() {
  replyImageInput.value?.click()
}
function readFileDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}
function compressImageFile(file) {
  if (file.size <= 900 * 1024 || file.type === 'image/gif') return readFileDataUrl(file)
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      try {
        const scale = Math.min(1, 1400 / Math.max(image.naturalWidth || 1, image.naturalHeight || 1))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round((image.naturalWidth || 1) * scale))
        canvas.height = Math.max(1, Math.round((image.naturalHeight || 1) * scale))
        canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/jpeg', 0.82))
      } catch {
        resolve('')
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      resolve('')
    }
    image.src = url
  })
}
async function onReplyImages(event) {
  const files = Array.from(event?.target?.files || []).filter((file) => file.type.startsWith('image/'))
  const room = Math.max(0, 9 - replyAttachments.value.length)
  for (const file of files.slice(0, room)) {
    const src = await compressImageFile(file)
    if (src) addReplyAttachment({ kind: 'image', src })
  }
  if (files.length > room) showStatus('一封信最多附 9 张图片或表情包')
  if (event?.target) event.target.value = ''
}function sendLetter() {
  const body = draft.value.trim()
  const isReply = composeKind.value === 'reply' && replyTarget.value
  const attachments = isReply ? replyAttachments.value.map((item) => ({ ...item })) : []
  if ((!body && !attachments.length) || !composeContactId.value) return
  const letter = addUserLetter(composeContactId.value, body, {
    kind: isReply ? 'reply' : 'sent',
    replyToId: replyTarget.value?.id || null,
    attachments,
  })
  if (!letter) return
  activeTab.value = isReply ? 'replies' : 'sent'
  closeComposer()
  showStatus(isReply ? '回信已寄出' : '信件已寄出')
}function openLetter(letter) {
  openedLetter.value = letter
}function reply(letter) {
  openComposer('reply', letter)
}
function favorite(letter) {
  toggleLetterFavorite(letter.id)
}
function remove(letter) {
  if (!window.confirm('删除这封信件？')) return
  deleteLetter(letter.id)
}
function showStatus(text) {
  status.value = text
  clearTimeout(statusTimer)
  statusTimer = setTimeout(() => { status.value = '' }, 1800)
}
function formatDate(timestamp) {
  const date = new Date(Number(timestamp) || Date.now())
  const now = new Date()
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  const dayStart = (value) => Date.UTC(value.getFullYear(), value.getMonth(), value.getDate())
  const diff = Math.floor((dayStart(now) - dayStart(date)) / 86400000)
  if (diff <= 0) return `今天 ${time}`
  if (diff === 1) return `昨天 ${time}`
  if (date.getFullYear() === now.getFullYear()) return `${date.getMonth() + 1}月${date.getDate()}日 ${time}`
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${time}`
}
function letterTitle(letter) {
  return letter.direction === 'incoming' ? `来自 ${letter.contactName}` : `寄给 ${letter.contactName}`
}
function excerpt(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  return clean.length > 64 ? `${clean.slice(0, 64)}…` : clean
}
</script><template>
  <section class="mail">
    <header class="mail-hero">
      <div class="mail-title-block">
        <span>LETTERS</span>
        <strong>信箱</strong>
        <small>把想说的话慢慢写下来</small>
      </div>
      <button class="mail-write-button" type="button" @click="openComposer('sent')">写一封信</button>
    </header>
    <teleport to="#app-topbar-page-actions">
      <button class="mail-topbar-icon" type="button" aria-label="信箱设置" title="信箱设置" @click="openMailboxSettings">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>
      </button>
      <button class="mail-topbar-icon" type="button" aria-label="写信统计" title="写信统计" @click="letterStatsOpen = true">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19v-6M12 19V7M19 19v-9"/></svg>
      </button>
    </teleport>
    <nav class="mail-tabs">
      <button v-for="tab in tabs" :key="tab.id" type="button" :class="{ active: activeTab === tab.id }" @click="activeTab = tab.id">
        {{ tab.label }}<small>{{ tabCount(tab.id) }}</small>
      </button>
    </nav>
    <div v-if="status" class="mail-status">{{ status }}</div>

    <section v-if="composerOpen" class="mail-composer">
      <header><strong>{{ composeKind === 'reply' ? '回信' : '寄信' }}</strong><button type="button" aria-label="关闭写信" @click="closeComposer">×</button></header>
      <div v-if="composeKind === 'reply' && replyTarget" class="reply-reference">
        <span>回复 {{ replyTarget.contactName }}</span><p>{{ excerpt(replyTarget.body) }}</p>
      </div>
      <label v-else class="mail-contact-select">
        <span>收信人</span>
        <select v-model="composeContactId"><option v-for="contact in contacts" :key="contact.id" :value="contact.id">{{ contactName(contact.id) }}</option></select>
      </label>
      <textarea v-model="draft" rows="5" maxlength="2000" placeholder="写下这封信的内容…"></textarea>
      <div class="composer-actions">
        <button type="button" @click="closeComposer">取消</button>
        <button class="primary" type="button" :disabled="!draft.trim() || !composeContactId" @click="sendLetter">寄出</button>
      </div>
    </section>    <div class="mail-list">
      <article v-for="letter in letters" :key="letter.id" class="letter" @click="openLetter(letter)">
        <header class="letter-head">
          <span class="letter-avatar" :style="{ background: senderColorOf(letter) }">
            <img v-if="senderAvatarImageOf(letter)" :src="senderAvatarImageOf(letter)" alt="" />
            <template v-else>{{ senderAvatarOf(letter) }}</template>
          </span>
          <div class="letter-who"><strong>{{ letterTitle(letter) }}</strong><time>{{ formatDate(letter.createdAt) }}</time></div>
          <span v-if="letter.favorite" class="favorite-mark">已收藏</span>
        </header>
        <p class="letter-preview">{{ letterPreview(letter) }}</p>
      </article>
      <div v-if="!letters.length" class="mail-empty">
        <strong>{{ activeTab === 'favorites' ? '还没有收藏的信件' : '这里还没有信件' }}</strong>
        <span>{{ activeTab === 'sent' ? '点击右上角“写一封信”开始寄信。' : '新的信件会自动出现在这里。' }}</span>
      </div>
    </div>
    <teleport to="body">
      <div v-if="openedLetter" class="letter-modal-layer" @click.self="openedLetter = null">
        <article class="letter-modal">
          <header class="letter-modal-head">
            <span class="letter-avatar" :style="{ background: senderColorOf(openedLetter) }">
              <img v-if="senderAvatarImageOf(openedLetter)" :src="senderAvatarImageOf(openedLetter)" alt="" />
              <template v-else>{{ senderAvatarOf(openedLetter) }}</template>
            </span>
            <div class="letter-who">
              <strong>{{ letterTitle(openedLetter) }}</strong>
              <time>{{ formatDate(openedLetter.createdAt) }}</time>
            </div>
          </header>
          <p v-if="openedLetter.body" class="letter-modal-body">{{ openedLetter.body }}</p>
          <div v-if="attachmentsOf(openedLetter).length" class="letter-modal-attachments">
            <img v-for="item in attachmentsOf(openedLetter)" :key="item.id" :src="item.src" :class="['mail-attachment', { sticker: item.kind === 'sticker' }]" alt="" />
          </div>
          <footer class="letter-modal-actions">
            <button v-if="openedLetter.direction === 'incoming'" type="button" @click="reply(openedLetter)">回信</button>
            <button type="button" @click="favorite(openedLetter)">{{ openedLetter.favorite ? '取消收藏' : '收藏' }}</button>
            <button class="danger" type="button" @click="remove(openedLetter)">删除</button>
            <button type="button" @click="openedLetter = null">关闭</button>
          </footer>
        </article>
      </div>
    </teleport>
    <teleport to="body">
      <section v-if="replyPageOpen && replyTarget" class="mochi-mail-reply-page" aria-label="回信详情">
        <div class="chat-head">
          <button class="ch-back" type="button" aria-label="返回信箱" @click="closeComposer">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
          </button>
          <span class="ch-name">回信 · 给 <b>{{ replyTarget.contactName || contactName(replyTarget.contactId) }}</b></span>
        </div>
        <div class="cal-scroll">
          <div id="mail-reply-original">
            <div class="mail-paper">
              <div class="mail-paper-head"><span class="mail-paper-author">{{ replyTarget.contactName || contactName(replyTarget.contactId) }}</span><span class="mail-paper-date">{{ formatDate(replyTarget.createdAt) }}</span></div>
              <div class="mail-paper-title">来信</div>
              <div v-if="replyTarget.body" class="mail-paper-body">{{ replyTarget.body }}</div>
              <div v-if="attachmentsOf(replyTarget).length" class="mail-paper-attachments">
                <img v-for="item in attachmentsOf(replyTarget)" :key="item.id" :src="item.src" :class="['mail-attachment', { sticker: item.kind === 'sticker' }]" alt="" />
              </div>
            </div>
          </div>
          <div class="mail-compose">
            <div class="mail-toolbar">
              <button class="mail-tb mail-tb-sticker" type="button" title="表情包" aria-label="插入表情包" @click="replyStickerOpen = !replyStickerOpen">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9.5l.01.01M15 9.5l.01.01"/></svg>
              </button>
              <button class="mail-tb mail-tb-image" type="button" title="上传图片" aria-label="上传图片" @click="chooseReplyImage">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5-9 9"/></svg>
              </button>
            </div>
            <input ref="replyImageInput" class="mail-reply-file" type="file" accept="image/*" multiple @change="onReplyImages" />

            <div class="mail-paper">
              <div class="mail-paper-head"><span class="mail-paper-author">我的回信</span><span class="mail-paper-date">{{ formatDate(Date.now()) }}</span></div>
              <div v-if="replyAttachments.length" class="mail-reply-attachment-preview">
                <div v-for="item in replyAttachments" :key="item.id" :class="['mail-attachment-preview', { sticker: item.kind === 'sticker' }]">
                  <img :src="item.src" alt="" />
                  <button type="button" aria-label="移除附件" @click="removeReplyAttachment(item.id)">×</button>
                </div>
              </div>
              <textarea id="mail-reply-input" v-model="draft" class="mail-compose-input" rows="10" maxlength="2000"></textarea>
            </div>
          </div>
        </div>
        <StickerPickerDialog :open="replyStickerOpen" @close="replyStickerOpen = false" @select="addReplySticker" />
        <div class="mail-send-bar">
          <button class="ta-add-btn" type="button" :disabled="!draft.trim() && !replyAttachments.length" @click="sendLetter">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><path d="M22 2L15 22 11 13 2 9l20-7z"/></svg>封 · 寄出
          </button>
        </div>
      </section>
    </teleport>
<teleport to="body">
      <div v-if="mailboxSettingsOpen" class="mail-sheet-layer" @click.self="mailboxSettingsOpen = false">
        <article class="mail-sheet">
          <header class="mail-sheet-head">
            <div><span>LETTER SETTINGS</span><strong>信箱设置</strong></div>
            <button type="button" aria-label="关闭信箱设置" @click="mailboxSettingsOpen = false">×</button>
          </header>
          <div class="mail-sheet-body">
            <section class="mail-sheet-section">
              <div class="mail-sheet-title">按联系人设置</div>
              <div class="mail-contact-chips">
                <button v-for="contact in contacts" :key="contact.id" type="button" :class="{ active: mailboxSettingsContactId === contact.id }" @click="switchMailboxSettingsContact(contact.id)">{{ contactName(contact.id) }}</button>
              </div>
            </section>
            <section class="mail-sheet-section">
              <label class="mail-toggle-row"><span><b>开启主动来信</b><small>关闭后仍会保留每位联系人的排期</small></span><input v-model="mailboxSettingsDraft.proactiveLettersEnabled" type="checkbox" /></label>
              <label class="mail-toggle-row"><span><b>信箱通知</b><small>新来信时显示站内提示</small></span><input v-model="mailboxSettingsDraft.mailboxNotifications" type="checkbox" /></label>
            </section>
            <section class="mail-sheet-section">
              <div class="mail-sheet-title">主动来信排期</div>
              <div class="mail-setting-grid">
                <label><span>每天最多（封）</span><input v-model.number="mailboxSettingsDraft.letterDailyMax" type="number" min="0" max="99" /></label>
                <label><span>写信概率（%）</span><input v-model.number="mailboxSettingsDraft.letterWriteChance" type="number" min="0" max="100" /></label>
                <label><span>最短间隔（分钟）</span><input v-model.number="mailboxSettingsDraft.letterWriteMinInterval" type="number" min="1" max="1440" /></label>
                <label><span>最长间隔（分钟）</span><input v-model.number="mailboxSettingsDraft.letterWriteMaxInterval" type="number" min="1" max="1440" /></label>
              </div>
              <p class="mail-sheet-note">每位联系人独立计时。到点后 3 分钟内判定；超过 3 分钟算错过，直接排下一封。每天最多填 0 表示不限。</p>
            </section>
            <section class="mail-sheet-section">
              <div class="mail-sheet-title">信件内容</div>
              <div class="mail-setting-grid">
                <label><span>最少字卡条数</span><input v-model.number="mailboxSettingsDraft.letterCardMin" type="number" min="1" max="50" /></label>
                <label><span>最多字卡条数</span><input v-model.number="mailboxSettingsDraft.letterCardMax" type="number" min="1" max="50" /></label>
              </div>
              <label class="mail-toggle-row mail-dictionary-toggle"><span><b>使用词典拼字</b><small>开启后，来信和回信优先从词典字卡中抽取内容</small></span><input v-model="mailboxSettingsDraft.letterDictionaryEnabled" type="checkbox" /></label>
            </section>
            <section class="mail-sheet-section">
              <div class="mail-sheet-title">联系人发表情包和图片</div>
              <div class="mail-setting-grid">
                <label><span>表情包概率（%）</span><input v-model.number="mailboxSettingsDraft.letterStickerChance" type="number" min="0" max="100" /></label>
                <label><span>图片概率（%）</span><input v-model.number="mailboxSettingsDraft.letterPhotoChance" type="number" min="0" max="100" /></label>
              </div>
              <p class="mail-sheet-note">采用 mochi字卡的独立判定：表情包默认 10%、图片默认 5%。两者同时命中时，同一条消息里会同时出现 1 个表情包和 1 张图片；只命中一项时单独发送。</p>
            </section><section class="mail-sheet-section">
              <div class="mail-sheet-title">回信</div>
              <div class="mail-setting-grid">
                <label><span>回信概率（%）</span><input v-model.number="mailboxSettingsDraft.letterReplyChance" type="number" min="0" max="100" /></label>
                <label><span>最快回复（分钟）</span><input v-model.number="mailboxSettingsDraft.letterReplyMin" type="number" min="1" max="1440" /></label>
                <label><span>最慢回复（分钟）</span><input v-model.number="mailboxSettingsDraft.letterReplyMax" type="number" min="1" max="1440" /></label>
              </div>
            </section>
          </div>
          <footer class="mail-sheet-actions"><button type="button" @click="mailboxSettingsOpen = false">取消</button><button class="primary" type="button" @click="saveMailboxSettings">保存并重排</button></footer>
        </article>
      </div>

      <div v-if="letterStatsOpen" class="mail-sheet-layer" @click.self="letterStatsOpen = false">
        <article class="mail-sheet mail-stats-sheet">
          <header class="mail-sheet-head">
            <div><span>LETTER STATS</span><strong>写信统计</strong></div>
            <button type="button" aria-label="关闭写信统计" @click="letterStatsOpen = false">×</button>
          </header>
          <div class="mail-sheet-body">
            <div class="mail-stat-grid">
              <div><span>收到主动来信</span><strong>{{ letterStats.incoming }}</strong></div>
              <div><span>收到回信</span><strong>{{ letterStats.replies }}</strong></div>
              <div><span>我寄出的信</span><strong>{{ letterStats.sent }}</strong></div>
              <div><span>收藏</span><strong>{{ letterStats.favorites }}</strong></div>
              <div><span>收到总字数</span><strong>{{ letterStats.receivedChars }}</strong></div>
              <div><span>寄出总字数</span><strong>{{ letterStats.sentChars }}</strong></div>
              <div><span>平均每封来信</span><strong>{{ letterStats.averageReceived }} 字</strong></div>
              <div><span>信件总数</span><strong>{{ letterStats.total }}</strong></div>
            </div>
            <section class="mail-sheet-section">
              <div class="mail-sheet-title">按联系人</div>
              <div v-if="letterStats.byContact.length" class="mail-contact-stats">
                <div v-for="row in letterStats.byContact" :key="row.id">
                  <strong>{{ row.name }}</strong>
                  <span>来信 {{ row.received }} · 回信 {{ row.replies }} · 寄出 {{ row.sent }} · {{ row.chars }} 字</span>
                </div>
              </div>
              <p v-else class="mail-sheet-note">还没有可统计的信件。</p>
            </section>
            <section class="mail-sheet-section mail-stat-dates">
              <span>第一封：{{ letterStats.firstAt ? formatDate(letterStats.firstAt) : '还没有' }}</span>
              <span>最近一封：{{ letterStats.lastAt ? formatDate(letterStats.lastAt) : '还没有' }}</span>
            </section>
          </div>
          <footer class="mail-sheet-actions"><button class="primary" type="button" @click="letterStatsOpen = false">关闭</button></footer>
        </article>
      </div>
    </teleport>  </section>
</template><style scoped>
.mail { max-width: 720px; margin: 0 auto; display: flex; flex-direction: column; gap: 10px; }
.mail-hero { padding: 16px 18px; border: 1px solid var(--theme-border-soft); border-radius: 18px; background: #fff; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.mail-hero > div { display: flex; flex-direction: column; gap: 3px; }
.mail-hero strong { color: var(--theme-primary); font-size: 20px; font-weight: 800; }
.mail-hero span { color: var(--theme-muted); font-size: 10.5px; }
.mail-hero button, .composer-actions button, .letter-actions button { border: 1px solid var(--theme-border); border-radius: 10px; background: #fff; color: var(--theme-primary); font-size: 10.5px; font-weight: 700; cursor: pointer; }
.mail-hero button { padding: 9px 13px; }.mail-tabs { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); border: 1px solid var(--theme-border-soft); border-radius: 0; background: transparent; overflow: hidden; }
.mail-tabs button { padding: 11px 4px; border: 0; border-radius: 0; background: transparent; box-shadow: none; color: var(--theme-text); font-size: 11px; font-weight: 800; cursor: pointer; }
.mail-tabs button.active { background: transparent; color: var(--theme-primary); }
.mail-tabs small { margin-left: 4px; color: var(--theme-muted); font-size: 9px; }
.mail-status { padding: 8px 10px; border-radius: 10px; background: var(--theme-soft); color: var(--theme-primary); font-size: 10.5px; text-align: center; }
.mail-composer { padding: 13px; border: 1px solid var(--theme-border); border-radius: 16px; background: #fff; display: flex; flex-direction: column; gap: 9px; }
.mail-composer header { display: flex; justify-content: space-between; align-items: center; }
.mail-composer header strong { color: var(--theme-primary); font-size: 13px; }
.mail-composer header button { width: 28px; height: 28px; padding: 0; border: 0; border-radius: 0; background: transparent; box-shadow: none; color: var(--theme-primary); cursor: pointer; }.reply-reference { padding: 9px 10px; border-left: 3px solid var(--theme-accent); border-radius: 8px; background: var(--theme-surface); }
.reply-reference span { color: var(--theme-primary); font-size: 10px; font-weight: 800; }
.reply-reference p { margin: 3px 0 0; color: var(--theme-muted); font-size: 10px; line-height: 1.5; }
.mail-contact-select { display: flex; flex-direction: column; gap: 5px; color: var(--theme-text); font-size: 10px; font-weight: 700; }
.mail-contact-select select, .mail-composer textarea { width: 100%; padding: 9px 10px; border: 1px solid var(--theme-border); border-radius: 10px; background: #fff; color: var(--theme-text-strong); font-size: 11px; }
.mail-composer textarea { resize: vertical; line-height: 1.65; }
.composer-actions { display: flex; justify-content: flex-end; gap: 7px; }
.composer-actions button { padding: 8px 12px; }
.composer-actions button.primary { border-color: var(--theme-primary); background: var(--theme-primary); color: #fff; }
.composer-actions button:disabled { opacity: .45; cursor: default; }.mail-list { display: flex; flex-direction: column; gap: 10px; }
.letter { padding: 14px 15px; border: 1px solid var(--theme-border-soft); border-radius: 17px; background: #fff; box-shadow: 0 5px 18px rgba(var(--theme-primary-rgb), .05); }
.letter-head { display: flex; align-items: center; gap: 10px; }
.letter-avatar { flex: none; width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; overflow: hidden; color: #fff; font-size: 13px; font-weight: 800; }
.letter-avatar img { width: 100%; height: 100%; object-fit: cover; }
.letter-who { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.letter-who strong { color: var(--theme-text-strong); font-size: 12px; font-weight: 800; }
.letter-who time { color: var(--theme-muted); font-size: 9.5px; }.favorite-mark { flex: none; padding: 0; border: 0; border-radius: 0; background: transparent; color: var(--theme-primary); font-size: 9px; font-weight: 700; }
.letter-body { margin: 11px 0 12px; color: #333; font-size: 12px; line-height: 1.8; white-space: pre-wrap; overflow-wrap: anywhere; }
.letter-actions { display: flex; gap: 14px; padding-top: 9px; border-top: 1px solid var(--theme-border-soft); }
.letter-actions button { padding: 0; border: 0 !important; border-radius: 0 !important; background: transparent !important; box-shadow: none !important; color: var(--theme-primary); font-size: 10px; appearance: none; }
.letter-actions button.danger { color: var(--theme-accent-warm); }
.mail-empty { min-height: 260px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; color: var(--theme-muted); text-align: center; }
.mail-empty strong { color: var(--theme-primary); font-size: 12px; }
.mail-empty span { font-size: 10px; }
@media (max-width: 560px) { .mail-tabs button { font-size: 10px; } .mail-hero { padding: 13px 14px; } }

.letter{cursor:pointer}
.letter-preview{margin:10px 0 0;color:var(--theme-text);font-size:11.5px;line-height:1.65;overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical}
.letter-modal-layer{position:fixed;inset:0;z-index:180;display:grid;place-items:center;padding:14px;background:rgba(var(--theme-overlay-rgb),.42);backdrop-filter:blur(8px)}
.letter-modal{width:min(620px,100%);max-height:calc(100dvh - 28px);overflow:auto;padding:18px;border-radius:18px;background:var(--theme-surface);box-shadow:0 20px 52px rgba(var(--theme-overlay-rgb),.28)}
.letter-modal-head{display:flex;align-items:center;gap:10px}
.letter-modal-body{margin:16px 0;color:var(--theme-text);font-size:13px;line-height:1.85;white-space:pre-wrap;overflow-wrap:anywhere}
.letter-modal-actions{display:flex;gap:18px;padding-top:12px;border-top:1px solid var(--theme-border-soft)}
.letter-modal-actions button{padding:0;border:0;background:transparent;box-shadow:none;color:var(--theme-primary);font-size:10.5px;cursor:pointer}
.letter-modal-actions button.danger{color:var(--theme-accent-warm)}.letter-ai-result{display:flex;flex-direction:column;gap:5px;margin:0 0 14px;padding:10px 12px;border-radius:12px;background:var(--theme-soft);color:var(--theme-text);font-size:11.5px;line-height:1.7;white-space:pre-wrap}.letter-ai-result strong{color:var(--theme-primary);font-size:10.5px}.letter-ai-error{margin:0 0 12px;color:var(--theme-accent-warm);font-size:10.5px;line-height:1.6}.mail-hero-actions{display:flex;align-items:center;gap:7px;flex:none}
.mail-icon-button{width:36px;height:36px;padding:0!important;display:grid;place-items:center;border-radius:50%!important;background:var(--theme-soft)!important}
.mail-icon-button svg{width:17px;height:17px;fill:currentColor;stroke:currentColor;stroke-width:1.7;fill:none;stroke-linecap:round;stroke-linejoin:round}
.mail-icon-button:first-child svg{fill:currentColor;stroke:none}
.mail-write-button{padding:9px 13px!important}
.mail-sheet-layer{position:fixed;inset:0;z-index:220;display:flex;align-items:flex-end;justify-content:center;padding:0;background:rgba(var(--theme-overlay-rgb),.4);backdrop-filter:blur(8px)}
.mail-sheet{width:min(620px,100%);max-height:min(90dvh,760px);display:flex;flex-direction:column;border-radius:22px 22px 0 0;background:var(--theme-surface);box-shadow:0 -20px 60px rgba(var(--theme-overlay-rgb),.26);overflow:hidden}
.mail-sheet-head{flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 18px 13px;border-bottom:1px solid var(--theme-border-soft)}
.mail-sheet-head>div{display:flex;flex-direction:column;gap:2px}.mail-sheet-head span{color:var(--theme-muted);font-size:9px;letter-spacing:.18em}.mail-sheet-head strong{color:var(--theme-text-strong);font-size:19px}
.mail-sheet-head button{width:32px;height:32px;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none;color:var(--theme-muted);font-size:20px;line-height:1}
.mail-sheet-body{flex:1;min-height:0;overflow-y:auto;padding:7px 18px 14px}.mail-sheet-section{padding:13px 0;border-bottom:1px solid var(--theme-border-soft)}.mail-sheet-section:last-child{border-bottom:0}
.mail-sheet-title{margin-bottom:10px;color:var(--theme-text-strong);font-size:12px;font-weight:800}
.mail-contact-chips{display:flex;flex-wrap:wrap;gap:6px}.mail-contact-chips button{padding:7px 11px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-soft);color:var(--theme-text);font-size:10px;font-weight:700}.mail-contact-chips button.active{border-color:var(--theme-primary);background:var(--theme-primary);color:#fff}
.mail-toggle-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:8px 0}.mail-toggle-row>span{display:flex;flex-direction:column;gap:3px}.mail-toggle-row b{color:var(--theme-text-strong);font-size:11.5px}.mail-toggle-row small{color:var(--theme-muted);font-size:9.5px}.mail-toggle-row input{width:18px;height:18px;accent-color:var(--theme-primary)}
.mail-setting-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.mail-setting-grid label{display:flex;flex-direction:column;gap:5px;color:var(--theme-muted);font-size:9.5px}.mail-setting-grid input{width:100%;box-sizing:border-box;padding:9px 10px;border:1px solid var(--theme-border-soft);border-radius:10px;background:#fff;color:var(--theme-text-strong);font-size:12px}
.mail-sheet-note{margin:9px 0 0;color:var(--theme-muted);font-size:9.5px;line-height:1.7}.mail-sheet-actions{flex:none;display:flex;gap:8px;padding:12px 18px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--theme-border-soft)}.mail-sheet-actions button{flex:1;min-height:42px;border:1px solid var(--theme-border-soft);border-radius:12px;background:var(--theme-soft);color:var(--theme-text);font-weight:800}.mail-sheet-actions button.primary{border-color:var(--theme-primary);background:var(--theme-primary);color:#fff}
.mail-stat-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:14px 0}.mail-stat-grid>div{min-height:72px;padding:12px;box-sizing:border-box;border:1px solid var(--theme-border-soft);border-radius:14px;background:var(--theme-soft);display:flex;flex-direction:column;justify-content:space-between}.mail-stat-grid span{color:var(--theme-muted);font-size:9.5px}.mail-stat-grid strong{color:var(--theme-text-strong);font-size:20px}
.mail-contact-stats{display:flex;flex-direction:column;gap:8px}.mail-contact-stats>div{padding:10px 11px;border-radius:12px;background:var(--theme-soft);display:flex;flex-direction:column;gap:4px}.mail-contact-stats strong{color:var(--theme-text-strong);font-size:11px}.mail-contact-stats span{color:var(--theme-muted);font-size:9.5px;line-height:1.5}.mail-stat-dates{display:flex;flex-direction:column;gap:5px;color:var(--theme-muted);font-size:9.5px}
@media(max-width:560px){.mail-hero-actions{gap:5px}.mail-write-button{padding:8px 10px!important;font-size:9.5px!important}.mail-icon-button{width:33px;height:33px}.mail-setting-grid{grid-template-columns:1fr}.mail-sheet{max-height:92dvh}}.mail-title-block{display:flex;flex-direction:column;gap:2px;min-width:0}.mail-title-block>span{color:var(--theme-muted);font-size:8px;font-weight:700;letter-spacing:.22em}.mail-title-block>strong{font-size:24px;line-height:1.15}.mail-title-block>small{color:var(--theme-muted);font-size:10px}
.mail-head-btns{display:flex;align-items:center;gap:7px;margin-left:auto;flex:none}.mail-head-btns .mail-icon-button{background:transparent!important;border-color:var(--theme-border-soft)!important}
.mail-fab{position:sticky;bottom:18px;z-index:20;align-self:flex-end;width:52px;height:52px;margin:-56px 4px 0 0;border:0;border-radius:50%;background:var(--theme-primary);color:#fff;font-size:28px;line-height:1;box-shadow:0 10px 28px rgba(var(--theme-primary-rgb),.28);cursor:pointer}.mail-fab:active{transform:scale(.94)}
.mail-dictionary-toggle{margin-top:10px;padding-top:12px;border-top:1px solid var(--theme-border-soft)}
@media(max-width:560px){.mail-title-block>strong{font-size:21px}.mail-head-btns{gap:5px}.mail-fab{width:48px;height:48px;margin-top:-52px}}.mail-topbar-icon{width:32px;height:32px;padding:0;display:grid;place-items:center;border:0;border-radius:0;background:transparent;box-shadow:none;color:var(--theme-primary);cursor:pointer}.mail-topbar-icon svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.mail-topbar-icon:first-child svg{fill:currentColor;stroke:none}.mail-topbar-icon:active{opacity:.7;transform:scale(.94)}
.mail-write-button{white-space:nowrap}.mochi-mail-reply-page{position:fixed;inset:0;z-index:400;display:flex;flex-direction:column;overflow:hidden;background:var(--theme-bg);color:var(--theme-text)}
.mochi-mail-reply-page .chat-head{flex:none;display:flex;align-items:center;gap:10px;padding:calc(8px + env(safe-area-inset-top)) 16px 10px;background:rgba(255,255,255,.94);border-bottom:1px solid rgba(0,0,0,.1);box-shadow:0 2px 8px rgba(0,0,0,.04)}
.mochi-mail-reply-page .ch-back{width:34px;height:34px;flex:none;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none;color:#111;display:grid;place-items:center;cursor:pointer}
.mochi-mail-reply-page .ch-back svg{width:34px;height:34px;display:block}.mochi-mail-reply-page .ch-name{flex:1;min-width:0;font-size:17px;font-weight:700;letter-spacing:.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#111}.mochi-mail-reply-page .ch-name b{font-weight:800}
.mochi-mail-reply-page .cal-scroll{flex:1;min-height:0;overflow-y:auto;scrollbar-width:none;padding:14px 18px 0}.mochi-mail-reply-page .cal-scroll::-webkit-scrollbar{display:none}
.mochi-mail-reply-page .mail-paper{background:#fff;border:1px solid rgba(0,0,0,.1);border-radius:12px;overflow:hidden;margin-bottom:12px}
.mochi-mail-reply-page .mail-paper-head{display:flex;align-items:center;justify-content:space-between;padding:12px 14px 10px;border-bottom:1px solid rgba(0,0,0,.08)}
.mochi-mail-reply-page .mail-paper-author{font-size:13px;font-weight:700;color:#171717}.mochi-mail-reply-page .mail-paper-date{font-size:10px;color:#8c8c8c}
.mochi-mail-reply-page .mail-paper-title{padding:10px 14px 0;font-size:15px;font-weight:700;color:#171717}
.mochi-mail-reply-page .mail-paper-body{padding:8px 14px 14px;color:#333;font-size:13px;line-height:24px;word-break:break-word;white-space:pre-wrap}
.mochi-mail-reply-page .mail-compose{padding:4px 0}.mochi-mail-reply-page .mail-toolbar{display:flex;gap:8px;margin-bottom:8px;flex-wrap:wrap}
.mochi-mail-reply-page .mail-tb{flex:0 0 auto;width:38px;height:38px;padding:0;border:1px solid rgba(0,0,0,.1);border-radius:50%;background:rgba(255,255,255,.92);color:#555;display:grid;place-items:center;cursor:pointer}.mochi-mail-reply-page .mail-tb svg{width:18px;height:18px}.mochi-mail-reply-page .mail-tb:active{background:rgba(0,0,0,.08)}
.mochi-mail-reply-page .mail-reply-img-hint{margin:6px 0 10px;color:var(--theme-muted);font-size:11px;line-height:1.6}
.mochi-mail-reply-page .mail-compose .mail-paper{background:#fff;margin-bottom:0}.mochi-mail-reply-page .mail-compose-input{width:100%;min-height:220px;padding:14px;box-sizing:border-box;border:0;outline:0;background:transparent;color:#171717;font-family:inherit;font-size:15px;line-height:2;resize:vertical}
.mochi-mail-reply-page .mail-send-bar{flex:none;padding:10px 18px calc(10px + env(safe-area-inset-bottom));background:var(--theme-bg)}
.mochi-mail-reply-page .ta-add-btn{width:100%;min-height:44px;padding:9px 16px;border:0;border-radius:10px;background:#171717;color:#fff;font-family:inherit;font-size:13px;font-weight:600;cursor:pointer}.mochi-mail-reply-page .ta-add-btn svg{width:15px;height:15px;margin-right:4px;vertical-align:-2px}.mochi-mail-reply-page .ta-add-btn:active{opacity:.85}.mochi-mail-reply-page .ta-add-btn:disabled{opacity:.4;cursor:default}
@media(max-width:560px){.mochi-mail-reply-page .cal-scroll{padding:12px 14px 0}.mochi-mail-reply-page .mail-send-bar{padding-left:14px;padding-right:14px}.mochi-mail-reply-page .mail-compose-input{min-height:240px}}
.mail-paper-attachments{padding:8px 14px 14px;display:flex;flex-wrap:wrap;gap:7px}.mail-attachment{width:88px;height:88px;object-fit:cover;border-radius:9px;border:1px solid rgba(0,0,0,.08);background:#f5f5f5}.mail-attachment.sticker{object-fit:contain;background:transparent;border:0}
.mail-reply-attachment-preview{display:flex;flex-wrap:wrap;gap:7px;padding:10px 14px 0}.mail-attachment-preview{position:relative;width:64px;height:64px;border-radius:9px;background:#f5f5f5;border:1px solid rgba(0,0,0,.08);padding:3px;box-sizing:border-box}.mail-attachment-preview img{width:100%;height:100%;object-fit:cover;border-radius:6px;display:block}.mail-attachment-preview.sticker img{object-fit:contain}.mail-attachment-preview button{position:absolute;top:-6px;right:-6px;width:20px;height:20px;padding:0;border:1px solid rgba(0,0,0,.12);border-radius:50%;background:#fff;color:#555;font-size:14px;line-height:1;box-shadow:0 2px 6px rgba(0,0,0,.12)}
.letter-modal-attachments{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 14px}.letter-modal-attachments .mail-attachment{width:100px;height:100px}.mail-reply-file{display:none}
</style>
