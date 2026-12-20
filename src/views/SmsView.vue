<script setup>
import { ref, computed, onMounted, onUnmounted, nextTick, watch } from 'vue'
import { settings } from '../settings'
import { go, store } from '../store'
import { lettersForTab, markMailboxLetterRead } from '../mailbox'
import { formatWishDate, formatWishPrice, requestWishOrderFocus } from '../wishlist'
import { chatBackgroundStyle as makeChatBackgroundStyle } from '../background-style'
import { cropImage } from '../image-crop'
import { imageFileToDataUrl } from '../image-utils'
import { avatarFrameStyle } from '../avatar-frame-style'
import { cjPopClose, cjPopOpen, refreshWorldSense, worldSenseSummary } from '../world-sense-engine'
import { buildQuoteFields } from '../quote'
import StickerPickerDialog from '../components/StickerPickerDialog.vue'
import ActionGlyph from '../components/ActionGlyph.vue'
import LineGlyph from '../components/LineGlyph.vue'
import ContactSettingsDialog from '../components/ContactSettingsDialog.vue'
import SafeImage from '../components/SafeImage.vue'
import DecisionToolPanel from '../components/DecisionToolPanel.vue'
import AskToolPanel from '../components/AskToolPanel.vue'
import AskMessageCard from '../components/AskMessageCard.vue'
import TransferPanel from '../components/TransferPanel.vue'
import GiftMarketPanel from '../components/GiftMarketPanel.vue'
import { CHAT_TOOL_CATALOG, isChatToolEnabled } from '../chat-tools'
import { languageLabel, translateText } from '../translation'
import {
  DEFAULT_NUDGE_TEXTS,
  allNudgeSymbols,
  allNudgeTexts,
  outgoingNudgeText,
} from '../nudge'
import {
  chatState,
  closeChat,
  contactById,
  contactDisplayName,
  createGroup,
  deleteMessage,
  forwardMessages,
  groupById,
  groupMembers,
  markRead,
  openGroup,
  recallMessage,
  openChat as openChatById,
  refreshUnread,
  receiveIncomingMessage,
  saveChatDataNow,
  sendOutgoing,
  sendIncomingText,
  startOutgoingCall,
  sendText,
  setConversationMuted,
  setConversationPinned,
  triggerProactiveForActiveChat,
  unreadOf,
  updateGroup,
  sendGroupMemberMessage,
  startGroupCall,
  joinGroupCall,
  leaveGroupCall,
  endGroupCall,
  deleteGroup,
} from '../chat'
import { claimGiftBoxEntry, recordGiftBox } from '../market-store'
import {
  musicState,
  answerMusicInvite,
  cancelListenInvite,
  createOutgoingListenInvite,
  playTrack,
  trackById,
} from '../music-player'

const GIFT_CAT_COLOR = {
  default: '#f2f2f5',
  custom: '#e7f1ff',
  flower: '#f5d9df',
  food: '#f3e2c9',
  daily: '#d9ece8',
  virtual: '#e5dcf2',
}
const contacts = computed(() => chatState.contacts)
const groups = computed(() => chatState.groups)
const activeId = computed({
  get: () => chatState.activeId,
  set: (value) => {
    if (value) openChatById(value)
    else closeChat()
  },
})
const activeGroup = computed(() => groupById(chatState.activeGroupId))
const active = computed(() => activeGroup.value || contactById(activeId.value))
const activeIsGroup = computed(() => Boolean(activeGroup.value))
const worldSenseClock = ref(0)
let worldSenseTimer = null
const activeWorldSenseStatus = computed(() => {
  worldSenseClock.value
  if (!active.value || activeIsGroup.value) return ''
  return worldSenseSummary(active.value.id)
})
const chatMessageGap = computed(() => {
  const skin = settings.chatBubbleSkin
  if (skin === 'xiemao' || skin === 'xiemao-reverse') return '20px'
  if (skin === 'shuise') return '25px'
  if (skin === 'baitu') return '23px'
  return '15px'
})
const selectingCards = computed(() => {
  if (!active.value) return false
  return activeIsGroup.value
    ? chatState.selectingGroupId === active.value.id
    : chatState.selectingContactId === active.value.id
})
const MESSAGE_PAGE_SIZE = 80
const chatRef = ref(null)
const chatField = ref(null)
const composerHasText = ref(false)
const visibleMessageLimit = ref(MESSAGE_PAGE_SIZE)
const currentMessages = computed(() =>
  (active.value?.messages || []).filter((message) => message && typeof message === 'object' && !Array.isArray(message))
)
const visibleMessages = computed(() => {
  const messages = currentMessages.value
  const limit = visibleMessageLimit.value
  return messages.length > limit ? messages.slice(-limit) : messages
})
const hiddenMessageCount = computed(() => Math.max(0, currentMessages.value.length - visibleMessageLimit.value))
const visibleMessageTimeIds = computed(() => {
  const visibleIds = new Set()
  let anchorDate = null
  for (const [index, message] of visibleMessages.value.entries()) {
    const date = messageDate(message)
    const crossedDay = anchorDate && calendarDayNumber(date) !== calendarDayNumber(anchorDate)
    const elapsed = anchorDate ? date.getTime() - anchorDate.getTime() : 0
    if (!anchorDate || crossedDay || elapsed < 0 || elapsed >= 5 * 60 * 1000) {
      visibleIds.add(message.id || `visible-${index}`)
      anchorDate = date
    }
  }
  return visibleIds
})

const menuOpen = ref(false)
const stickerOpen = ref(false)
const messageMenuOpen = ref(false)
const messageTarget = ref(null)
const recalledPeekOpen = ref({})
const cardRecallOpen = ref({})
const quoteTarget = ref(null)
const multiSelectMode = ref(false)
const selectedMessageIds = ref([])
const inlineActionMode = ref('actions')
const forwardMessagesList = ref([])
const infoTitle = ref('')
const infoText = ref('')
const infoLoading = ref(false)
const chatNotice = ref('')
const sheet = ref(null) // 'transfer' 打开转账弹窗，'gift' 打开心意集市
const giftDetailMessage = ref(null)
const transferDetailMessage = ref(null)
const groupMembersForTools = computed(() => activeIsGroup.value ? groupMembers(active.value) : [])
const popupRecipients = computed(() => activeIsGroup.value ? groupMembersForTools.value.map((member) => ({ id: member.id, name: nameOf(member) })) : [])
const photoInput = ref(null)
const nudgeOpen = ref(false)
const nudgeText = ref(DEFAULT_NUDGE_TEXTS[0])
const nudgeSymbol = ref('✦')
const nudgeGroupContactId = ref('')
const customNudgeSymbolInput = ref('')
const customNudgeTextInput = ref('')
const photoPreviewSrc = ref('')
const batchSendMode = ref(false)
const stagedOutgoingMessages = ref([])
const batchSending = ref(false)
const activeChatTool = ref('')
const searchKeyword = ref('')
const searchFrom = ref('')
const searchTo = ref('')

const WORKBENCH_TOOL_IDS = new Set([
  'decision',
  'search',
])

const toolDefinitions = computed(() => Object.fromEntries(
  CHAT_TOOL_CATALOG
    .filter((tool) => WORKBENCH_TOOL_IDS.has(tool.id) && (tool.id === 'search' || isChatToolEnabled(settings.chatTools, tool.id)))
    .map((tool) => [tool.id, {
      ...tool,
      hint: tool.hint || tool.description,
    }])
))

function runChatToolAction(id) {
  if (id === 'batchSend') toggleBatchSendMode()
  else if (id === 'photo') pickPhotos()
  else if (id === 'gift') openSheet('gift')
  else if (id === 'nudge') openNudgeCard()
  else if (id === 'listenTogether') inviteListenTogether()
  else if (id === 'voiceCall') startCall('voice')
  else if (id === 'videoCall') startCall('video')
  else if (id === 'transfer') openSheet('transfer')
  else openChatTool(id)
}

const chatToolItems = computed(() => CHAT_TOOL_CATALOG
  .filter((tool) => !['voiceCall', 'videoCall', 'search'].includes(tool.id))
  .filter((tool) => isChatToolEnabled(settings.chatTools, tool.id))
  .map((tool) => ({
    id: tool.id,
    label: tool.label,
    icon: tool.icon,
    active: tool.id === 'batchSend' ? batchSendMode.value : false,
    action: () => runChatToolAction(tool.id),
  })))
const chatToolPages = computed(() => {
  const items = chatToolItems.value
  return Array.from({ length: Math.ceil(items.length / 8) }, (_, index) => items.slice(index * 8, index * 8 + 8))
})
const activeTool = computed(() => toolDefinitions.value[activeChatTool.value] || null)
const chatSearchResults = computed(() => {
  const messages = active.value?.messages || []
  const keyword = searchKeyword.value.trim().toLowerCase()
  if (!keyword && !searchFrom.value && !searchTo.value) return []
  return messages.filter((message) => {
    const date = localMessageDate(message)
    if (searchFrom.value && date < searchFrom.value) return false
    if (searchTo.value && date > searchTo.value) return false
    return !keyword || messageText(message).toLowerCase().includes(keyword)
  }).slice(-(settings.chatTools?.searchResultLimit || 80)).reverse()
})

let quoteJumpTimer = null
let stagedSequence = 0
let composerComposing = false


const messageActionItems = computed(() => {
  const functionCard = isFunctionCardMessage(messageTarget.value)
  const items = [
    { key: 'copy', label: '复制', icon: 'copy' },
    { key: 'translate', label: '翻译', icon: 'translate' },
    { key: 'quote', label: '引用', icon: 'quote' },
    { key: 'forward', label: '转发', icon: 'forward' },
    { key: 'multi', label: '多选', icon: 'multiselect' },
  ].filter((item) => !functionCard || !['copy', 'translate', 'quote', 'recall'].includes(item.key))
  if (messageTarget.value?.from === 'me' && !functionCard) {
    items.push({ key: 'recall', label: '撤回', icon: 'recall' })
  }
  if (settings.allowMessageDelete !== false) items.push({ key: 'delete', label: '删除', icon: 'delete' })
  return items
})

const groupCreateOpen = ref(false)
const groupName = ref('')
const selectedMemberIds = ref([])
const optionsOpen = ref(false)
const contactSettingsOpen = ref(false)
const callChooserOpen = ref(false)
const optionsTarget = ref(null)
const groupDraft = ref(null)
const groupCallPickerOpen = ref(false)
const groupCallPanelOpen = ref(false)
const groupCallKind = ref('voice')
const groupCallSelectedIds = ref([])
const activeGroupCall = computed(() => (
  chatState.call?.groupId && activeGroup.value?.id === chatState.call.groupId ? chatState.call : null
))
const groupCallParticipantCount = computed(() => (
  (activeGroupCall.value?.joinedMemberIds?.length || 0) + (activeGroupCall.value?.userJoined ? 1 : 0)
))
const groupCallTitle = computed(() => `${(activeGroupCall.value?.kind || groupCallKind.value) === 'video' ? '视频' : '语音'}群通话`)

const selectedMessages = computed(() => {
  if (!active.value) return []
  const ids = new Set(selectedMessageIds.value)
  return currentMessages.value.filter((message) => ids.has(message.id))
})

const forwardCandidates = computed(() => {
  const currentKind = activeIsGroup.value ? 'group' : 'contact'
  const currentId = active.value?.id
  return conversations.value.filter(
    (conversation) => !(conversation.kind === currentKind && conversation.id === currentId)
  )
})

const conversations = computed(() => {
  const direct = contacts.value.map((contact) => ({
    kind: 'contact',
    id: contact.id,
    item: contact,
    last: contact.messages[contact.messages.length - 1] || null,
    pinned: Boolean(contact.pinned),
    muted: Boolean(contact.muted),
  }))
  const groupList = groups.value.map((group) => ({
    kind: 'group',
    id: group.id,
    item: group,
    last: group.messages[group.messages.length - 1] || null,
    pinned: Boolean(group.pinned),
    muted: Boolean(group.muted),
  }))
  return [...direct, ...groupList].sort(
    (a, b) => Number(b.pinned) - Number(a.pinned)
  )
})


function lastMsg(c) {
  const list = Array.isArray(c?.messages) ? c.messages : []
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const message = list[index]
    if (message && typeof message === 'object' && !Array.isArray(message)) return message
  }
  return { id: '', text: '', time: '', type: 'text' }
}
function messageDate(message) {
  const stamp = Number(message?.createdAt)
  if (Number.isFinite(stamp) && stamp > 0) return new Date(stamp)
  const now = new Date()
  const [hour, minute] = String(message?.time || '').split(':').map(Number)
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    Number.isFinite(hour) ? hour : now.getHours(),
    Number.isFinite(minute) ? minute : now.getMinutes()
  )
}

function calendarDayNumber(date) {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000)
}

function formatConversationTime(message) {
  const date = messageDate(message)
  const now = new Date()
  const time = message?.time ||
    `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  const dayDiff = calendarDayNumber(now) - calendarDayNumber(date)
  if (dayDiff <= 0) return time
  if (dayDiff === 1) return `昨天 ${time}`
  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日 ${time}`
  }
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${time}`
}

function avatarTimeLabel(message) {
  const stamp = Number(message?.createdAt)
  if (Number.isFinite(stamp) && stamp > 0) {
    const date = new Date(stamp)
    return [date.getHours(), date.getMinutes(), date.getSeconds()]
      .map((value) => String(value).padStart(2, '0'))
      .join(':')
  }
  const time = String(message?.time || '').trim()
  return time ? (time.split(':').length >= 3 ? time : time + ':00') : ''
}

function previewOf(c) {
  const m = lastMsg(c)
  if (m.type === 'transfer' || m.type === 'redpacket') return `[转账] ¥${m.transferAmount ?? m.rpAmount ?? m.amount}`
  if (m.type === 'photo') return '[图片]'
  if (m.type === 'location') return '[位置]'
  if (m.type === 'file') return '[文件]'
  if (m.type === 'gift') return '[礼物]'
  if (m.type === 'wishOrder') return `[许愿订单] ${m.wishOrder?.no || ''}`.trim()
  if (m.type === 'call') return m.text
  if (m.type === 'ask') return '[问问他] ' + (m.text || '')
  if (m.type === 'sticker') return '[表情包]'
  if (m.type === 'media') return '[表情包][图片]'
  if (m.type === 'voice') return m.text || '[语音]'
  if (m.type === 'listenInvite') return '[一起听邀请]'
  if (m.type === 'songPush') return `[推歌] ${m.trackName || m.text || ''}`.trim()
  return m.text
}

function avatarImageOf(contact) {
  return contact?.avatarImage || ''
}

function avatarFrameSkinOf(contact) {
  return String(contact?.avatarFrameSkin || settings.contactAvatarFrameSkin || 'none')
}

function messageAvatarFrameSkin(message) {
  if (!message) return 'none'
  if (message.from === 'me') return settings.userAvatarFrameSkin || 'none'
  if (activeIsGroup.value) return avatarFrameSkinOf(contactById(message.senderId))
  return avatarFrameSkinOf(active.value)
}

function meAvatarImage() {
  return settings.anniversaryAvatarB || ''
}

function nameOf(contact) {
  return contactDisplayName(contact)
}

const chatBackgroundStyle = computed(() =>
  makeChatBackgroundStyle(
    active.value?.chatBackground,
    active.value?.chatBackgroundOpacity
  )
)

function scrollBottom() {
  nextTick(() => {
    const el = chatRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

function loadOlderMessages() {
  const el = chatRef.value
  const previousHeight = el?.scrollHeight || 0
  const previousTop = el?.scrollTop || 0
  const total = active.value?.messages?.length || 0
  visibleMessageLimit.value = Math.min(total, visibleMessageLimit.value + MESSAGE_PAGE_SIZE)
  nextTick(() => {
    if (!chatRef.value) return
    chatRef.value.scrollTop = chatRef.value.scrollHeight - previousHeight + previousTop
  })
}
const NUDGE_TEXTS_PER_PAGE = 6
const nudgeTextPage = ref(0)
const nudgeTextPageCount = computed(() => Math.max(1, Math.ceil(nudgeTexts.value.length / NUDGE_TEXTS_PER_PAGE)))
const visibleNudgeTexts = computed(() => {
  const start = nudgeTextPage.value * NUDGE_TEXTS_PER_PAGE
  return nudgeTexts.value.slice(start, start + NUDGE_TEXTS_PER_PAGE)
})
function changeNudgeTextPage(offset) {
  nudgeTextPage.value = (nudgeTextPage.value + offset + nudgeTextPageCount.value) % nudgeTextPageCount.value
}

const nudgeTexts = computed(() => allNudgeTexts())
const nudgeSymbols = computed(() => allNudgeSymbols())
const nudgeTargetContact = computed(() => groupMembersForTools.value.find((member) => member.id === nudgeGroupContactId.value) || groupMembersForTools.value[0] || null)
const nudgeTargetName = computed(() => activeIsGroup.value ? (nudgeTargetContact.value ? nameOf(nudgeTargetContact.value) : '大家') : nameOf(active.value))
const nudgePreview = computed(() =>
  outgoingNudgeText(nudgeText.value, nudgeSymbol.value, nudgeTargetName.value)
)
function wishMessageStatusLabel(status) {
  return {
    pending: '待接受',
    accepted: '待完成',
    completed: '已完成',
    rejected: '已拒绝',
  }[status] || status
}
function wishMessageSummary(message) {
  const items = message?.wishOrder?.items
  if (!Array.isArray(items)) return ''
  return items.filter((item) => item && typeof item === 'object').map((item) => `${item.name || '商品'} × ${item.qty || 1}`).join('；')
}
function openWishOrderMessage(message) {
  const id = String(message?.wishOrder?.id || '')
  if (!id) return
  requestWishOrderFocus(id)
  go('wishlist')
}

function composerValue() {
  return String(chatField.value?.value ?? '')
}
function setComposerValue(value) {
  const next = String(value ?? '')
  if (chatField.value) chatField.value.value = next
  composerHasText.value = Boolean(next.trim())
  nextTick(resizeComposer)
}
function handleComposerInput(event) {
  const hasText = Boolean(String(event.target?.value || '').trim())
  if (composerHasText.value !== hasText) composerHasText.value = hasText
  resizeComposer()
}
function resizeComposer() {
  const field = chatField.value
  if (!field) return
  field.style.height = 'auto'
  field.style.height = `${Math.min(104, Math.max(40, field.scrollHeight))}px`
}

function handleComposerEnter(event) {
  if (event.isComposing || composerComposing) return
  if (settings.enterForNewline) {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault()
      send()
    }
    return
  }
  event.preventDefault()
  send()
}

function handleComposerCompositionStart() {
  composerComposing = true
}

function handleComposerCompositionEnd() {
  composerComposing = false
  nextTick(resizeComposer)
}
function outgoingPreview(payload) {
  if (!payload) return ''
  if (payload.type === 'photo') return payload.text ? `[照片] ${payload.text}` : '[照片]'
  if (payload.type === 'sticker') return '[表情包]'
  if (payload.type === 'media') return '[表情包][图片]'
  if (payload.type === 'transfer') return `[转账] ¥${payload.transferAmount ?? payload.amount} ${payload.transferNote || payload.text || ''}`.trim()
  if (payload.type === 'redpacket') return `[转账] ¥${payload.transferAmount ?? payload.rpAmount ?? payload.amount} ${payload.transferNote || payload.rpWish || payload.text || ''}`.trim()
  if (payload.type === 'location') return `[位置] ${payload.text || ''}`.trim()
  if (payload.type === 'gift') return `[礼物] ${payload.text || ''}`.trim()
  if (payload.type === 'nudge') return payload.text || '[拍一拍]'
  if (payload.type === 'voice') return payload.text || '[语音]'
  if (payload.type === 'listenInvite') return '[一起听邀请]'
  if (payload.type === 'songPush') return `[推歌] ${payload.trackName || payload.text || ''}`.trim()
  if (payload.type === 'ask') return `[问问他] ${payload.text || ''}`.trim()
  return payload.text || '[消息]'
}

function stageOutgoing(payload) {
  stagedOutgoingMessages.value.push({
    id: `staged-${Date.now()}-${++stagedSequence}`,
    payload: { ...payload },
  })
}

function dispatchOutgoing(payload) {
  if (batchSendMode.value) {
    if (!batchSending.value) stageOutgoing(payload)
    return true
  }
  sendOutgoing(payload)
  scrollBottom()
  return false
}

function toggleBatchSendMode() {
  if (batchSending.value) return
  menuOpen.value = false
  if (batchSendMode.value) {
    batchSendMode.value = false
    stagedOutgoingMessages.value = []
    return
  }
  batchSendMode.value = true
}

function removeStagedMessage(id) {
  if (batchSending.value) return
  stagedOutgoingMessages.value = stagedOutgoingMessages.value.filter((item) => item.id !== id)
}

function clearStagedMessages() {
  if (batchSending.value) return
  stagedOutgoingMessages.value = []
}

function sendStagedMessages() {
  if (
    batchSending.value ||
    !stagedOutgoingMessages.value.length ||
    !active.value
  ) {
    return
  }

  const targetKind = activeIsGroup.value ? 'group' : 'contact'
  const targetId = active.value.id
  const items = stagedOutgoingMessages.value.map((item) => ({
    ...item,
    payload: { ...item.payload },
  }))

  batchSending.value = true
  items.forEach((item, index) => {
    setTimeout(() => {
      sendOutgoing(item.payload, {
        targetKind,
        targetId,
        scheduleReply: index === items.length - 1,
      })
      scrollBottom()
      if (index === items.length - 1) {
        stagedOutgoingMessages.value = []
        batchSending.value = false
        batchSendMode.value = false
      }
    }, index * 420)
  })
}

function openPhotoPreview(message) {
  if (!message?.src) return
  if (multiSelectMode.value) {
    toggleSelected(message.id)
    return
  }
  photoPreviewSrc.value = message.src
}

function openChat(c) {
  openChatById(c.id)
  const auto = settings.contactAutoSettings?.[c.id] || {}
  if (auto.forceOpenLetterOn === true && Math.random() * 100 < Number(auto.forceOpenLetterChance ?? 20)) {
    lettersForTab('incoming')
      .filter((letter) => letter.contactId === c.id && !letter.read)
      .forEach((letter) => markMailboxLetterRead(letter.id))
  }
  menuOpen.value = false
  sheet.value = null
  scrollBottom()
}

function openGroupChat(group) {
  openGroup(group.id)
  menuOpen.value = false
  sheet.value = null
  scrollBottom()
}

function openConversation(conversation) {
  if (conversation.kind === 'group') openGroupChat(conversation.item)
  else openChat(conversation.item)
}

function openWorldSensePop() {
  if (!active.value || activeIsGroup.value) return
  cjPopOpen(active.value.id)
}
function toggleWorldSensePop() {
  const pop = document.getElementById('cjPop')
  if (pop && !pop.hidden) {
    cjPopClose()
    return
  }
  openWorldSensePop()
}

function backToConversationList() {
  closeChat()
  menuOpen.value = false
  sheet.value = null
  quoteTarget.value = null
  cancelMultiSelect()
}

function openActiveOptions() {
  if (!active.value) return
  if (!activeIsGroup.value) {
    contactSettingsOpen.value = true
    return
  }
  openOptions({
    kind: 'group',
    id: active.value.id,
    item: active.value,
    pinned: Boolean(active.value.pinned),
    muted: Boolean(active.value.muted),
  })
}
function openCallChooser() {
  if (!active.value) return
  if (chatState.call) {
    flashChatNotice('当前已有正在进行的通话')
    return
  }
  callChooserOpen.value = true
}
function chooseCallKind(kind) {
  callChooserOpen.value = false
  startCall(kind)
}
function handleContactSettingsDeleted() {
  contactSettingsOpen.value = false
  backToConversationList()
}

function toggleMember(id) {
  selectedMemberIds.value = selectedMemberIds.value.includes(id)
    ? selectedMemberIds.value.filter((item) => item !== id)
    : [...selectedMemberIds.value, id]
}

function createGroupChat() {
  if (selectedMemberIds.value.length < 2) {
    window.alert('至少选择两个联系人')
    return
  }
  const group = createGroup(groupName.value, selectedMemberIds.value)
  if (!group) return
  groupCreateOpen.value = false
  groupName.value = ''
  selectedMemberIds.value = []
  openGroupChat(group)
}

function flashChatNotice(message) {
  chatNotice.value = message
  window.setTimeout(() => {
    if (chatNotice.value === message) chatNotice.value = ''
  }, 1600)
}

function openGroupCallPicker(kind) {
  menuOpen.value = false
  if (!activeIsGroup.value || !active.value) return
  if (chatState.call) {
    flashChatNotice('当前已有正在进行的通话')
    return
  }
  groupCallKind.value = kind === 'video' ? 'video' : 'voice'
  groupCallSelectedIds.value = groupMembersForTools.value.map((member) => member.id)
  groupCallPickerOpen.value = true
}

function toggleGroupCallMember(id) {
  groupCallSelectedIds.value = groupCallSelectedIds.value.includes(id)
    ? groupCallSelectedIds.value.filter((item) => item !== id)
    : [...groupCallSelectedIds.value, id]
}

function confirmGroupCall() {
  if (!activeIsGroup.value || !active.value) return
  if (!groupCallSelectedIds.value.length) {
    flashChatNotice('至少选择一位群成员')
    return
  }
  const started = startGroupCall(active.value.id, groupCallSelectedIds.value, groupCallKind.value)
  if (!started) {
    flashChatNotice('通话发起失败，请稍后重试')
    return
  }
  groupCallPickerOpen.value = false
}

function openGroupCallPanel() {
  if (!activeGroupCall.value) return
  groupCallPanelOpen.value = true
}

function joinActiveGroupCall() {
  if (joinGroupCall()) groupCallPanelOpen.value = true
}

function leaveActiveGroupCall() {
  leaveGroupCall()
  if (!chatState.call) groupCallPanelOpen.value = false
}

function endActiveGroupCall() {
  endGroupCall()
  groupCallPanelOpen.value = false
}


function openOptions(conversation) {
  optionsTarget.value = conversation
  if (conversation.kind === 'group') {
    const group = conversation.item
    groupDraft.value = {
      name: group.name,
      chatBackground: group.chatBackground || '',
      chatBackgroundOpacity: group.chatBackgroundOpacity ?? 60,
      avatarImage: group.avatarImage || '',
      memberIds: [...(group.memberIds || [])],
    }
  } else {
    groupDraft.value = null
  }
  optionsOpen.value = true
}

function togglePinned() {
  const target = optionsTarget.value
  if (!target) return
  const ok = setConversationPinned(target.kind, target.id, !target.pinned)
  if (!ok) {
    window.alert('最多只能置顶 10 个聊天会话')
    return
  }
  target.pinned = !target.pinned
}

function toggleMuted() {
  const target = optionsTarget.value
  if (!target) return
  setConversationMuted(target.kind, target.id, !target.muted)
  target.muted = !target.muted
}

async function pickGroupBackground(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file || !groupDraft.value) return
  const result = await cropImage(file, {
    title: '裁剪群聊背景',
    aspectRatio: 9 / 16,
    lockAspect: true,
    shape: 'rect',
    maxSide: 1600,
    quality: 0.84,
  })
  if (result) groupDraft.value.chatBackground = result
}

async function pickGroupAvatar(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file || !groupDraft.value) return
  const result = await cropImage(file, {
    title: '裁剪群头像',
    aspectRatio: 1,
    lockAspect: true,
    shape: 'circle',
    maxSide: 512,
    quality: 0.88,
  })
  if (result) groupDraft.value.avatarImage = result
}

function groupBgStyle() {
  const value = groupDraft.value?.chatBackground
  if (!value) return null
  return {
    backgroundImage: `url("${value.replace(/"/g, '%22')}")`,
    opacity: (groupDraft.value.chatBackgroundOpacity ?? 60) / 100,
  }
}

function toggleGroupDraftMember(contactId) {
  if (!groupDraft.value) return
  const ids = new Set(groupDraft.value.memberIds || [])
  if (ids.has(contactId)) ids.delete(contactId)
  else ids.add(contactId)
  groupDraft.value.memberIds = [...ids]
}

function removeSelectedGroup() {
  const target = optionsTarget.value
  if (!target || target.kind !== 'group') return
  if (!window.confirm(`确定解散并删除群聊“${target.item?.name || '群聊'}”吗？聊天记录也会一并删除。`)) return
  deleteGroup(target.id)
  optionsOpen.value = false
  if (activeIsGroup.value && active.value?.id === target.id) closeChat()
}

function saveGroupOptions() {
  const target = optionsTarget.value
  if (!target || target.kind !== 'group' || !groupDraft.value) return
  const memberIds = [...new Set(groupDraft.value.memberIds || [])].filter((id) => contactById(id))
  if (memberIds.length < 2) {
    window.alert('群聊至少需要两位联系人')
    return
  }
  updateGroup(target.id, {
    name: groupDraft.value.name.trim() || '群聊',
    chatBackground: groupDraft.value.chatBackground,
    chatBackgroundOpacity: groupDraft.value.chatBackgroundOpacity,
    avatarImage: groupDraft.value.avatarImage || '',
    memberIds,
  })
  target.item.name = groupDraft.value.name.trim() || '群聊'
  optionsOpen.value = false
}

function localMessageDate(message) {
  const date = new Date(Number(message?.createdAt) || Date.now())
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
function openChatTool(id) {
  activeChatTool.value = id
  menuOpen.value = false
  stickerOpen.value = false
  if (id === 'search') {
    searchKeyword.value = ''
    searchFrom.value = ''
    searchTo.value = ''
  }
}
function closeChatTool() {
  activeChatTool.value = ''
}

function jumpToSearchResult(message) {
  jumpToQuotedMessage({ messageId: message.id })
}
function toggleStickerPanel() {
  stickerOpen.value = !stickerOpen.value
  if (stickerOpen.value) menuOpen.value = false
}
function sendSticker(src) {
  dispatchOutgoing({ type: 'sticker', src, text: '[表情包]' })
  stickerOpen.value = false
  scrollBottom()
}

function makeProactive() {
  triggerProactiveForActiveChat()
  scrollBottom()
}

function rawMessageSourceLabels(message) {
  if (!message || message.from !== 'other') return []
  if (Array.isArray(message.sourceLabels) && message.sourceLabels.length) {
    return [...new Set(message.sourceLabels.filter(Boolean))]
  }
  const labels = []
  if (message.dictionary === true) labels.push('拼词')
  if (message.sourceCategory) labels.push(message.sourceCategory)
  if (message.sourceGroup) labels.push(message.sourceGroup)
  return [...new Set(labels)]
}
function messageSourceLabels(message) {
  if (!activeIsGroup.value && active.value?.hideCardSourceLabels === true) return []
  return rawMessageSourceLabels(message)
}

function worldSenseCardRows(message) {
  const card = message?.wcard || {}
  return [...(Array.isArray(card.ta) ? card.ta : []), ...(Array.isArray(card.you) ? card.you : [])]
}
function worldSenseCardSummary(message) {
  const rows = worldSenseCardRows(message)
  const text = rows.map((row) => String(row?.k || '') + '：' + String(row?.v || '')).join(' · ')
  return ['[世界感知]', text, message?.wcard?.say || ''].filter(Boolean).join(' · ')
}
function calendarCardSummary(message) {
  const card = message?.cal || {}
  return ['[日历留言]', card.t ? `今天的心情是「${card.t}」` : '', card.note || '', ...(Array.isArray(card.cards) ? card.cards : [])].filter(Boolean).join(' · ')
}
function calendarCardTime(value) {
  const date = new Date(Number(value) || Date.now())
  return String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0')
}
function worldSenseCardTime(value) {
  const date = new Date(Number(value) || Date.now())
  return String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0')
}
function messageText(message) {
  if (!message) return ''
  if (message.wcard) return worldSenseCardSummary(message)
  if (message.type === 'ask') return `[问问他] ${message.text || ''}`.trim()
  if (message.type === 'sticker') return '[表情包]'
  if (message.type === 'media') {
    const media = Array.isArray(message.media) ? message.media : []
    return media.filter((item) => item && typeof item === 'object').map((item) => item.kind === 'sticker' ? '[表情包]' : '[图片]').join('') || '[图片]'
  }
  if (message.type === 'photo') return '[图片] ' + (message.text || '')
  if (message.type === 'voice') return message.text || '[语音]'
  if (message.type === 'transfer') return `[转账] ¥${message.transferAmount ?? message.amount} ${message.transferNote || message.text || ''}`.trim()
  if (message.type === 'redpacket') return `[转账] ¥${message.transferAmount ?? message.rpAmount ?? message.amount} ${message.transferNote || message.rpWish || message.text || ''}`.trim()
  if (message.type === 'listenInvite') return message.text || '邀请你一起听歌'
  if (message.type === 'songPush') return message.text || `推了一首《${message.trackName || '一首歌'}》`
  if (!message.text && (message.sourceGroup === '世界感知' || (Array.isArray(message.sourceLabels) && message.sourceLabels.includes('世界感知')))) return '[世界感知]'
  return message.text || ''
}
function translatableMessageText(message) {
  if (!message || message.type === 'sticker') return ''
  if (message.type === 'media') return String(message.text || '').trim() === '[表情包][图片]' ? '' : String(message.text || '').trim()
  if (['photo', 'voice', 'transfer', 'redpacket'].includes(message.type)) {
    return String(message.text || '').trim()
  }
  return String(message.text || '').trim()
}

function onComposerFocus() {
  stickerOpen.value = false
  menuOpen.value = false
  scrollBottom()
}

function senderNameFor(message) {
  if (message.from === 'me') return settings.userName || '我'
  if (activeIsGroup.value) return message.senderName || nameOf(active.value)
  return nameOf(active.value)
}

function recalledPeekText(message) {
  const text = String(message?.text || '').trim()
  if (text && text !== '[表情包]') return text
  const summary = messageText(message)
  return summary && summary !== '[表情包]' ? summary : ''
}
function recalledPeekImage(message) {
  if (message?.type === 'sticker' || message?.type === 'photo') return message.src || ''
  return message?.giftImg || ''
}
function recallBatchMessages(message) {
  const messages = active.value?.messages || []
  if (!message?.sendBatchId) return [message]
  return messages.filter((item) => item && typeof item === 'object' && item.sendBatchId === message.sendBatchId && item.recalled)
}
function isRecallBatchAggregate(message) {
  return Boolean(message?.recalled && message.sendBatchId && recallBatchMessages(message).length > 1)
}
function shouldRenderMessage(message) {
  if (!message || typeof message !== 'object') return false
  if (!isRecallBatchAggregate(message)) return true
  return recallBatchMessages(message)[0]?.id === message.id
}
function recallBatchLines(message) {
  return recallBatchMessages(message).map((item) => {
    const text = recalledPeekText(item)
    if (text) return text
    return recalledPeekImage(item) ? (item.type === 'photo' ? '[图片]' : '[表情包]') : ''
  }).filter(Boolean)
}
function recalledCanPeek(message) {
  if (hasCardRetraction(message)) return retractedCardSegments(message).length > 0
  return isRecallBatchAggregate(message)
    ? recallBatchLines(message).length > 0
    : Boolean(recalledPeekText(message) || recalledPeekImage(message))
}
function isRecalledPeekOpen(message) {
  return Boolean(message?.id && recalledPeekOpen.value[message.id])
}
function toggleRecalledPeek(message) {
  if (!message?.id || !recalledCanPeek(message)) return
  recalledPeekOpen.value = { ...recalledPeekOpen.value, [message.id]: !recalledPeekOpen.value[message.id] }
  messageMenuOpen.value = false
}
function hasCardRetraction(message) {
  return Boolean(!message?.recalled && Array.isArray(message?.cardSegments) && message.cardSegments.length > 1 && Array.isArray(message?.cardRetracted) && message.cardRetracted.length)
}
function liveCardText(message) {
  if (!hasCardRetraction(message)) return message?.text || ''
  return message.cardSegments.map((segment, index) => ({ segment, index })).filter((item) => !message.cardRetracted.includes(item.index)).map((item) => item.segment).join(' ') || '…'
}
function retractedCardSegments(message) {
  return hasCardRetraction(message) ? message.cardSegments.filter((_, index) => message.cardRetracted.includes(index)) : []
}
function isCardRecallOpen(message) {
  return Boolean(message?.id && cardRecallOpen.value[message.id])
}
function toggleCardRecall(message) {
  if (!message?.id || !hasCardRetraction(message)) return
  cardRecallOpen.value = { ...cardRecallOpen.value, [message.id]: !cardRecallOpen.value[message.id] }
  messageMenuOpen.value = false
}

function toggleInlineActions(message) {
  if (message.recalled || multiSelectMode.value) return
  if (messageMenuOpen.value && messageTarget.value?.id === message.id) {
    messageMenuOpen.value = false
    return
  }
  messageTarget.value = message
  messageMenuOpen.value = true
  inlineActionMode.value = 'actions'
  infoTitle.value = ''
  infoText.value = ''
  infoLoading.value = false
  forwardMessagesList.value = []
}

function isFunctionCardMessage(message) {
  return ['call', 'songPush', 'listenInvite'].includes(message?.type)
}

function handleMessageContentClick(message) {
  if (multiSelectMode.value) {
    toggleSelected(message.id)
    return
  }
  if (isFunctionCardMessage(message)) return
  toggleInlineActions(message)
}

function callKindFromMessage(message) {
  return String(message?.text || '').includes('视频通话') ? 'video' : 'voice'
}

function redialCallMessage(message) {
  if (!active.value) return
  startCall(callKindFromMessage(message))
}

function closeChatPopovers() {
  menuOpen.value = false
  stickerOpen.value = false
  messageMenuOpen.value = false
}

function quoteLeadForBy(quoteBy = '') {
  if (!activeIsGroup.value) return '引用：'
  if (quoteBy === 'me') return '引用 我：'
  const contact = contactById(quoteBy)
  return contact ? '引用 ' + contactDisplayName(contact) + '：' : '引用：'
}
function quoteModelForMessage(message) {
  if (!message?.quote) return null
  const raw = message.quote
  const rawObject = raw && typeof raw === 'object' ? raw : null
  const quoteId = String(rawObject?.messageId || message.quoteId || message.quoteImgId || '')
  const quoteBy = rawObject?.sender ? '' : String(message.quoteBy || '')
  const source = (active.value?.messages || []).find((item) => item && typeof item === 'object' && String(item.id) === quoteId)
  const image = source?.type === 'sticker' || source?.type === 'photo' ? source.src || '' : ''
  let body = rawObject ? String(rawObject.text || '') : String(raw || '')
  if (image && (body === '[表情包]' || body === '[图片]')) body = ''
  return { quoteId, quoteImgId: String(message.quoteImgId || ''), quoteBy, text: body, image }
}
function quoteLeadForMessage(message) {
  return quoteLeadForBy(message?.quoteBy)
}
function jumpToQuotedMessage(quote) {
  if (!active.value || !chatRef.value || !quote) return
  const messages = (active.value.messages || []).filter((message) => message && typeof message === 'object')
  const quoteId = typeof quote === 'string' ? quote : (quote.quoteId || quote.messageId || quote.quoteImgId || '')
  let targetMessage = messages.find((message) => String(message.id) === String(quoteId))
  if (!targetMessage && quote.text) {
    targetMessage = messages.find((message) => !message.recalled && messageText(message) === quote.text)
      || messages.find((message) => !message.recalled && messageText(message).includes(quote.text))
  }
  if (!targetMessage) {
    chatNotice.value = '被引用的消息已不存在'
    setTimeout(() => (chatNotice.value = ''), 1400)
    return
  }
  const targetIndex = messages.findIndex((message) => message.id === targetMessage.id)
  if (targetIndex >= 0 && messages.length - targetIndex > visibleMessageLimit.value) {
    visibleMessageLimit.value = Math.min(messages.length, Math.ceil((messages.length - targetIndex) / MESSAGE_PAGE_SIZE) * MESSAGE_PAGE_SIZE)
    nextTick(() => jumpToQuotedMessage(quote))
    return
  }

  const target = [...chatRef.value.querySelectorAll('[data-message-id]')].find(
    (node) => node.dataset.messageId === targetMessage.id
  )
  if (!target) return

  messageMenuOpen.value = false
  target.scrollIntoView({ behavior: 'smooth', block: 'center' })
  target.classList.add('quote-jump-target')
  clearTimeout(quoteJumpTimer)
  quoteJumpTimer = setTimeout(() => target.classList.remove('quote-jump-target'), 1400)
}

function runMessageAction(key) {
  if (key === 'copy') copyMessage()
  else if (key === 'translate') translateMessage()
  else if (key === 'quote') quoteMessage()
  else if (key === 'forward') openForward([messageTarget.value])
  else if (key === 'multi') startMultiSelect()
  else if (key === 'recall') recallCurrentMessage()
  else if (key === 'delete') deleteCurrentMessage()
}

async function copyMessage() {
  const text = messageText(messageTarget.value)
  messageMenuOpen.value = false
  try {
    await navigator.clipboard.writeText(text)
    chatNotice.value = '已复制'
  } catch (e) {
    const area = document.createElement('textarea')
    area.value = text
    document.body.appendChild(area)
    area.select()
    document.execCommand('copy')
    area.remove()
    chatNotice.value = '已复制'
  }
  setTimeout(() => (chatNotice.value = ''), 1400)
}

async function translateMessage() {
  const message = messageTarget.value
  const text = translatableMessageText(message)
  inlineActionMode.value = 'result'
  infoTitle.value = '翻译'
  infoText.value = ''

  if (!text) {
    infoLoading.value = false
    infoText.value = '这条消息没有可翻译的文字内容。'
    return
  }

  infoLoading.value = true
  try {
    const result = await translateText(text)
    infoTitle.value = `翻译 · ${languageLabel(result.sourceLanguage)} → ${languageLabel(result.targetLanguage)}`
    infoText.value = result.text
  } catch (error) {
    infoText.value = error.message || '翻译失败，请检查网络后重试。'
  } finally {
    infoLoading.value = false
  }
}

function quoteMessage() {
  const message = messageTarget.value
  if (isFunctionCardMessage(message)) {
    messageMenuOpen.value = false
    return
  }
  const fields = buildQuoteFields(message)
  quoteTarget.value = {
    ...fields,
    messageId: fields.quoteId,
    sender: senderNameFor(message),
    text: fields.quote,
    image: message?.type === 'sticker' || message?.type === 'photo' ? message.src || '' : '',
  }
  messageMenuOpen.value = false
}

function startMultiSelect() {
  messageMenuOpen.value = false
  multiSelectMode.value = true
  selectedMessageIds.value = messageTarget.value ? [messageTarget.value.id] : []
}

function toggleSelected(id) {
  selectedMessageIds.value = selectedMessageIds.value.includes(id)
    ? selectedMessageIds.value.filter((item) => item !== id)
    : [...selectedMessageIds.value, id]
}

function cancelMultiSelect() {
  multiSelectMode.value = false
  selectedMessageIds.value = []
}

function openForward(messages) {
  if (!forwardCandidates.value.length) {
    window.alert('当前只有一个联系人，无法转发。')
    return
  }
  forwardMessagesList.value = messages
  inlineActionMode.value = 'forward'
}

function doForward(target) {
  forwardMessages(target.kind, target.id, forwardMessagesList.value)
  messageMenuOpen.value = false
  cancelMultiSelect()
  chatNotice.value = '已逐条转发'
  setTimeout(() => (chatNotice.value = ''), 1400)
}

function deleteCurrentMessage() {
  const message = messageTarget.value
  messageMenuOpen.value = false
  if (!message) return
  if (!window.confirm('删除这条消息？')) return
  deleteMessage(message.id)
}

function recallCurrentMessage() {
  const message = messageTarget.value
  messageMenuOpen.value = false
  if (!message || message.from !== 'me') return
  if (!window.confirm('撤回这条消息？')) return
  recallMessage(message.id)
}

function send() {
  const text = composerValue().trim()
  if (!text) return
  const quote = quoteTarget.value
  dispatchOutgoing({
    type: 'text',
    text,
    quote: quote?.quote || null,
    quoteBy: quote?.quoteBy || '',
    quoteImgId: quote?.quoteImgId || '',
    quoteId: quote?.quoteId || '',
  })
  setComposerValue('')
  quoteTarget.value = null
  menuOpen.value = false
  scrollBottom()
}

function toggleMenu() {
  menuOpen.value = !menuOpen.value
  if (menuOpen.value) stickerOpen.value = false
  sheet.value = null
  if (menuOpen.value) scrollBottom()
}

function openSheet(kind) {
  if (!active.value) return
  menuOpen.value = false
  sheet.value = kind
}

function scheduleTransferSettlement(message) {
  if (!message) return
  window.setTimeout(() => {
    const status = message.transferStatus || message.rpStatus || 'pending'
    if (!message || status !== 'pending') return
    if (Math.random() < 0.15) {
      message.transferStatus = 'returned'
      message.transferReturnedAt = Date.now()
      if ('rpStatus' in message) message.rpStatus = 'returned'
    } else {
      message.transferStatus = 'received'
      message.transferOpenedAt = Date.now()
      if ('rpStatus' in message) message.rpStatus = 'received'
    }
    saveChatDataNow()
  }, 2600 + Math.random() * 2800)
}

function sendTransfer(payload) {
  if (!active.value || !payload) return
  const isGroup = activeIsGroup.value
  const amountNumber = Math.max(0, Number(payload.amountNumber) || 0)
  const note = String(payload.wish || '').trim() || '心意'
  const cardPayload = {
    type: 'transfer',
    amount: amountNumber.toFixed(2),
    transferAmount: amountNumber,
    text: note,
    transferNote: note,
    transferStatus: 'pending',
    transferTs: Date.now(),
  }

  if (isGroup) {
    const member = groupMembersForTools.value.find((item) => item.id === payload.recipientId) || groupMembersForTools.value[0]
    if (!member) return
    dispatchOutgoing({
      ...cardPayload,
      transferRecipientId: member.id,
      transferRecipientName: nameOf(member),
      transferRecipientKind: 'contact',
    })
  } else {
    const before = active.value.messages?.length || 0
    dispatchOutgoing(cardPayload)
    if (!batchSendMode.value && (active.value.messages?.length || 0) > before) {
      const sent = active.value.messages[active.value.messages.length - 1]
      if (sent?.type === 'transfer') scheduleTransferSettlement(sent)
    }
  }

  sheet.value = null
  menuOpen.value = false
  nextTick(scrollBottom)
}
function sendGiftFromPanel(payload) {
  if (!active.value || !payload?.gift) return
  const gift = payload.gift
  const isGroup = activeIsGroup.value
  const recipient = isGroup
    ? (groupMembersForTools.value.find((item) => item.id === payload.recipientId) || groupMembersForTools.value[0])
    : active.value
  if (!recipient) return
  const wish = String(payload.wish || gift.wish || '心意').trim() || '心意'
  const entry = recordGiftBox(gift, 'out', wish, isGroup ? recipient.id : active.value.id)
  dispatchOutgoing({
    type: 'gift',
    text: gift.name,
    giftName: gift.name,
    giftWish: wish,
    note: wish,
    giftEmoji: gift.emoji || '🎁',
    giftImg: gift.img || '',
    giftPrice: Math.max(0, Number(gift.price) || 0),
    giftCat: gift.cat || '关怀',
    giftSelf: false,
    giftStatus: 'accepted',
    giftBoxId: entry?.id || '',
    giftRecipientId: isGroup ? recipient.id : '',
    giftRecipientName: isGroup ? nameOf(recipient) : '',
    giftSourceGroup: `我想要这个！ · ${gift.cat || '礼物'}`,
  })
  sheet.value = null
  menuOpen.value = false
  nextTick(scrollBottom)
}

function transferStatusOf(message) {
  return message?.transferStatus || message?.rpStatus || 'pending'
}

function openTransferDetail(message) {
  if (!message) return
  transferDetailMessage.value = message
}
function closeTransferDetail() {
  transferDetailMessage.value = null
}
function canRespondToTransfer(message) {
  return Boolean(message && message.from !== 'me' && transferStatusOf(message) === 'pending')
}
function respondTransfer(status) {
  const message = transferDetailMessage.value
  if (!message || !canRespondToTransfer(message)) return
  if (!['received', 'returned'].includes(status)) return
  message.transferStatus = status
  if ('rpStatus' in message) message.rpStatus = status
  if (status === 'received') message.transferOpenedAt = Date.now()
  else message.transferReturnedAt = Date.now()
  saveChatDataNow()
  const text = status === 'received' ? '已接受转账' : '已退回转账'
  chatNotice.value = text
  window.setTimeout(() => { if (chatNotice.value === text) chatNotice.value = '' }, 1800)
  window.setTimeout(closeTransferDetail, 420)
}

function transferAmountText(message) {
  return Number(message?.transferAmount ?? message?.rpAmount ?? message?.amount ?? 0).toFixed(2)
}

function transferNoteText(message) {
  return message?.transferNote || message?.rpWish || message?.text || '心意'
}

function transferSideLabel(message) {
  if (message?.from === 'me') return '我'
  if (activeIsGroup.value && message?.senderName) return message.senderName
  return nameOf(active.value)
}

function transferStatusLabel(message) {
  const status = transferStatusOf(message)
  if (status === 'received') return '已收款'
  if (status === 'returned') return '已退回'
  if (status === 'expired') return '已过期'
  return message?.from === 'me' ? '待TA收款' : '待收款'
}

function giftNoteOf(message) {
  return String(message?.giftWish || message?.note || '').trim()
}
function giftStatusOf(message) {
  const status = String(message?.giftStatus || '').trim()
  if (['accepted', 'rejected'].includes(status)) return status
  return message?.from === 'me' ? 'accepted' : 'pending'
}
function giftStatusLabel(message) {
  const status = giftStatusOf(message)
  if (status === 'accepted') return '已收下'
  if (status === 'rejected') return '已拒收'
  return '待接收'
}
function giftSenderLabel(message) {
  if (!message) return ''
  if (message.from === 'me') return '你'
  if (activeIsGroup.value && message.senderName) return message.senderName
  return active.value ? nameOf(active.value) : '对方'
}
function giftCardTitle(message) {
  const name = message?.giftName || message?.text || '礼物'
  if (message?.from === 'me') {
    const recipient = message?.giftRecipientName || (activeIsGroup.value ? 'TA' : (active.value ? nameOf(active.value) : 'TA'))
    return `你 给 ${recipient} 赠送了「${name}」`
  }
  return `${giftSenderLabel(message)} 给你赠送了「${name}」`
}
function canRespondToGift(message) {
  return Boolean(message && message.from !== 'me' && giftStatusOf(message) === 'pending')
}
function openGiftDetail(message) {
  if (!message) return
  giftDetailMessage.value = message
}
function closeGiftDetail() {
  giftDetailMessage.value = null
}
function respondGift(status) {
  const message = giftDetailMessage.value
  if (!message || !canRespondToGift(message)) return
  if (!['accepted', 'rejected'].includes(status)) return
  message.giftStatus = status
  if (status === 'accepted' && message.giftBoxId) claimGiftBoxEntry(message.giftBoxId)
  saveChatDataNow()
  chatNotice.value = status === 'accepted' ? '已收下这份心意' : '已拒收，礼物退回去了'
  window.setTimeout(() => { if (chatNotice.value === (status === 'accepted' ? '已收下这份心意' : '已拒收，礼物退回去了')) chatNotice.value = '' }, 1800)
  window.setTimeout(closeGiftDetail, 420)
}
function pickPhotos() {
  photoInput.value?.click()
}

async function onPhotoFiles(event) {
  const files = [...(event.target.files || [])].filter((file) =>
    file.type.startsWith('image/')
  )
  event.target.value = ''
  if (!files.length || !active.value) return
  menuOpen.value = false
  let firstPhoto = true
  for (const file of files) {
    try {
      const src = await imageFileToDataUrl(file, 1600, 0.84)
      if (!src) continue
      const typed = composerValue().trim()
      if (settings.mergeTextImage && firstPhoto && typed) {
        dispatchOutgoing({ type: 'photo', src, text: typed })
        setComposerValue('')
      } else {
        dispatchOutgoing({
          type: 'photo',
          src,
          text: file.name.replace(/\.[^.]+$/, '') || '\u7167\u7247',
        })
      }
      firstPhoto = false
    } catch (e) {
      console.warn('\u7167\u7247\u53d1\u9001\u5931\u8d25\uff1a', e)
    }
  }
  scrollBottom()
}

function openNudgeCard() {
  if (!active.value) return
  menuOpen.value = false
  nudgeText.value = DEFAULT_NUDGE_TEXTS[0]
  nudgeTextPage.value = 0
  nudgeSymbol.value = '✦'
  nudgeGroupContactId.value = activeIsGroup.value ? (groupMembersForTools.value[0]?.id || '') : ''
  customNudgeSymbolInput.value = ''
  customNudgeTextInput.value = ''
  nudgeOpen.value = true
}

function addCustomNudgeText() {
  const value = customNudgeTextInput.value.trim().slice(0, 80)
  if (!value) return
  if (!Array.isArray(settings.customNudgeTexts)) settings.customNudgeTexts = []
  if (!nudgeTexts.value.includes(value)) settings.customNudgeTexts.push(value)
  nudgeText.value = value
  nudgeTextPage.value = Math.floor(Math.max(0, nudgeTexts.value.length - 1) / NUDGE_TEXTS_PER_PAGE)
  customNudgeTextInput.value = ''
}
function addCustomNudgeSymbol() {
  const symbol = customNudgeSymbolInput.value.trim().slice(0, 8)
  if (!symbol) return
  if (!Array.isArray(settings.customNudgeSymbols)) settings.customNudgeSymbols = []
  if (!nudgeSymbols.value.includes(symbol)) settings.customNudgeSymbols.push(symbol)
  nudgeSymbol.value = symbol
  customNudgeSymbolInput.value = ''
}

function listenInviteOfMessage(message) {
  const inviteId = String(message?.inviteId || '')
  if (!inviteId) return null
  return (Array.isArray(musicState.invites) ? musicState.invites : [])
    .find((invite) => String(invite?.id || '') === inviteId) || null
}
function listenInviteStatus(message) {
  return String(listenInviteOfMessage(message)?.status || message?.status || 'waiting')
}
function isListenInviteWaiting(message) {
  return listenInviteStatus(message) === 'waiting'
}
function listenInviteTrackLine(message) {
  const invite = listenInviteOfMessage(message)
  const name = String(invite?.trackName || message?.trackName || '').trim()
  if (!name) return '随机播放一首歌'
  const artist = String(invite?.artist || message?.artist || '').trim()
  return artist ? `《${name}》 · ${artist}` : `《${name}》`
}
function listenInviteStatusText(message) {
  const status = listenInviteStatus(message)
  if (status === 'accepted') return message?.from === 'me' ? '对方已接受 · 正在一起听' : '已同意 · 正在一起听'
  if (status === 'declined') return message?.from === 'me' ? '对方婉拒了邀请' : '这次没有答应'
  if (status === 'later') return '先放一放 · 等会儿再听'
  if (status === 'cancelled') return '邀请已取消'
  if (status === 'empty') return '曲库为空，暂时没法一起听'
  return message?.from === 'me' ? '等待对方接受邀请' : '等待你回话'
}
function inviteListenTogether() {
  if (!active.value) return
  if (activeIsGroup.value) {
    flashChatNotice('一起听歌暂只支持单聊')
    return
  }
  if (!musicState.library.length) {
    flashChatNotice('曲库还是空的，先往音乐 APP 添加歌曲')
    return
  }
  menuOpen.value = false
  const invite = createOutgoingListenInvite(active.value.id)
  if (!invite) {
    flashChatNotice('当前无法发起一起听歌邀请')
    return
  }
  scrollBottom()
}
function answerListenInviteFromMessage(message, answer) {
  const invite = listenInviteOfMessage(message)
  const inviteId = invite?.id || message?.inviteId
  if (!inviteId) return
  if (!answerMusicInvite(inviteId, answer)) flashChatNotice('这条邀请已经处理过了')
}
function cancelListenInviteFromMessage(message) {
  const invite = listenInviteOfMessage(message)
  const inviteId = invite?.id || message?.inviteId
  if (!inviteId) return
  if (cancelListenInvite(inviteId)) flashChatNotice('已取消一起听邀请')
}
async function playPushedSong(message) {
  const track = trackById(String(message?.trackId || ''))
  if (!track) {
    flashChatNotice('这首歌已经不在曲库里了')
    return
  }
  const ok = await playTrack(track.id)
  if (!ok) {
    flashChatNotice('这首歌暂时播放不了')
    return
  }
  go('music')
}

function confirmNudge() {
  if (!active.value) return
  dispatchOutgoing({ type: 'nudge', text: nudgePreview.value, nudgeTargetId: activeIsGroup.value ? nudgeTargetContact.value?.id || '' : '', nudgeTargetName: nudgeTargetName.value })
  nudgeOpen.value = false
  menuOpen.value = false
  scrollBottom()
}

function startCall(kind) {
  if (!active.value) return
  menuOpen.value = false
  if (activeIsGroup.value) {
    openGroupCallPicker(kind)
    return
  }
  refreshWorldSense()
  const started = startOutgoingCall(kind)
  if (!started) flashChatNotice('当前已有正在进行的通话')
}
watch(
  () => store.groupCreateRequest,
  () => {
    if (store.page === 'sms' && !active.value) groupCreateOpen.value = true
  }
)

// 功能大全 → 直接打开某个聊天工具（工具 id 见 chat-tools.js）
watch(
  () => store.chatToolRequest,
  (req) => {
    if (!req) return
    store.chatToolRequest = null
    nextTick(() => {
      if (!active.value && chatState.contacts?.length) openChat(chatState.contacts[0])
      runChatToolAction(req.id)
    })
  }
)

watch(
  () => active.value?.id || '',
  () => {
    visibleMessageLimit.value = MESSAGE_PAGE_SIZE
    if (batchSending.value) return
    batchSendMode.value = false
    stagedOutgoingMessages.value = []
    stickerOpen.value = false
    photoPreviewSrc.value = ''
  }
)
watch(
  () => active.value?.messages.length || 0,
  () => {
    if (active.value) scrollBottom()
  }
)

onMounted(() => {
  worldSenseTimer = setInterval(() => { worldSenseClock.value += 1 }, 30000)
  refreshUnread()
  if (activeId.value) markRead(activeId.value)
  if (chatState.activeGroupId) {
    const group = groupById(chatState.activeGroupId)
    if (group) {
      group.messages.forEach((message) => {
        if (message.from === 'other') message.read = true
      })
    }
  }
  if (active.value) scrollBottom()
  // 从功能大全跳进来时，SmsView 刚挂载，watch 收不到请求，这里补一次
  const pendingTool = store.chatToolRequest
  if (pendingTool) {
    store.chatToolRequest = null
    nextTick(() => {
      if (!active.value && chatState.contacts?.length) {
        openChat(chatState.contacts[0])
      }
      runChatToolAction(pendingTool.id)
    })
  }
})

onUnmounted(() => {
  if (worldSenseTimer) clearInterval(worldSenseTimer)
})
</script>

<template>
  <section>
    <div class="sms-layout" :class="{ chatting: !!active }">
      <!-- 会话列表 -->
      <div class="echoes-character-card conv-panel">
        <div
          v-for="conversation in conversations"
          :key="conversation.kind + '-' + conversation.id"
          class="conv-item"
          :class="{
            active:
              conversation.kind === 'group'
                ? chatState.activeGroupId === conversation.id
                : chatState.activeId === conversation.id,
          }"
          @click="openConversation(conversation)"
        >
          <span class="avatar" :class="{ 'echoes-avatar-other': conversation.kind === 'contact' }" :data-avatar-frame-skin-id="conversation.kind === 'contact' ? avatarFrameSkinOf(conversation.item) : 'none'" :style="{ background: conversation.item.color }">
            <img v-if="avatarImageOf(conversation.item)" :src="avatarImageOf(conversation.item)" alt="" />
            <template v-else>{{ conversation.item.avatar }}</template>
            <img v-if="conversation.item.avatarFrame" class="avatar-frame" :src="conversation.item.avatarFrame" :style="avatarFrameStyle(conversation.item)" alt="" />
          </span>
          <span class="conv-main">
            <span class="conv-top">
              <span class="conv-name">{{ nameOf(conversation.item) }}</span>
              <span class="conv-time">{{ conversation.last?.time || '' }}</span>
            </span>
            <span class="conv-preview">{{ previewOf(conversation.item) }}</span>
          </span>
          <span v-if="unreadOf(conversation.item)" class="conv-unread">{{ unreadOf(conversation.item) }}</span>
        </div>
      </div>

      <!-- 对话 -->
      <div class="echoes-character-card chat-panel">
        <template v-if="active">
          <div class="echoes-chat-header chat-head">
            <button class="chat-back" type="button" aria-label="返回联系人列表" @click="backToConversationList"><LineGlyph type="back" /></button>
            <div class="chat-head-main">
              <h2>{{ nameOf(active) }}</h2>
              <span v-if="selectingCards" class="typing-indicator">
                <i></i><i></i><i></i>
                <em>{{ settings.typingIndicatorText || '正在挑选字卡' }}</em>
              </span>
              <button
                v-else-if="!activeIsGroup && activeWorldSenseStatus"
                id="cjChip"
                class="cj-chip"
                type="button"
                aria-label="世界感知速览"
                @click.stop="toggleWorldSensePop"
              >{{ activeWorldSenseStatus }}</button>
              <span v-else-if="activeIsGroup">{{ groupMembers(active).length + 1 }} 位成员</span>
            </div>
            <button class="chat-head-options clean-header-icon" type="button" aria-label="打电话" title="打电话" @click.stop="openCallChooser">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
            </button>
            <button class="chat-head-options clean-header-icon" type="button" aria-label="联系人设置" @click.stop="openActiveOptions">···</button>
          </div>

          <button
            v-if="activeGroupCall"
            type="button"
            class="group-call-banner"
            @click="openGroupCallPanel"
          >
            <span class="group-call-live" aria-hidden="true"></span>
            <span class="group-call-banner-copy">
              <strong>{{ groupCallTitle }}</strong>
              <small>{{ groupCallParticipantCount }} 人 · {{ activeGroupCall.status }}</small>
            </span>
            <b>{{ activeGroupCall.userJoined ? '管理' : '进入' }}</b>
          </button>
          <div v-if="multiSelectMode" class="multi-toolbar">
            <span>已选择 {{ selectedMessageIds.length }} 条</span>
            <button type="button" :disabled="!selectedMessageIds.length" @click="openForward(selectedMessages)">逐条转发</button>
            <button type="button" @click="cancelMultiSelect">取消</button>
          </div>

          <div v-if="chatNotice" class="chat-action-notice">{{ chatNotice }}</div>

          <div
            ref="chatRef"
            class="chat-scroll"
            :class="{ 'group-chat-scroll': activeIsGroup }"
            :style="[chatBackgroundStyle, { '--chat-message-gap': chatMessageGap }]"
            @click="closeChatPopovers"
          >
            <button
              v-if="hiddenMessageCount > 0"
              class="chat-load-older"
              type="button"
              @click.stop="loadOlderMessages"
            >
               加载更早记录（{{ hiddenMessageCount }} 条）
            </button>
            <template v-for="m in visibleMessages" :key="m.id">
              <div v-show="shouldRenderMessage(m)" class="chat-message-item" :data-message-id="m.id">
              <div
                v-if="messageMenuOpen && messageTarget?.id === m.id"
                class="inline-message-actions"
                @click.stop
              >
                <template v-if="inlineActionMode === 'actions'">
                  <button
                    v-for="item in messageActionItems"
                    :key="item.key"
                    type="button"
                    @click="runMessageAction(item.key)"
                  >
                    <ActionGlyph :type="item.icon" />
                    <small>{{ item.label }}</small>
                  </button>
                </template>

                <template v-else-if="inlineActionMode === 'forward'">
                  <div class="inline-forward-title">选择转发对象</div>
                  <div class="inline-forward-list">
                    <button
                      v-for="target in forwardCandidates"
                      :key="target.kind + '-' + target.id"
                      type="button"
                      @click="doForward(target)"
                    >
                      <span class="forward-avatar" :style="{ background: target.item.color }">{{ target.item.avatar }}</span>
                      <span>{{ nameOf(target.item) }}</span>
                    </button>
                  </div>
                </template>

                <template v-else>
                  <div class="inline-result">
                    <strong>{{ infoTitle }}</strong>
                    <span v-if="infoLoading">正在处理…</span>
                    <span v-else>{{ infoText }}</span>
                  </div>
                  <button class="inline-result-close" type="button" @click="messageMenuOpen = false">关闭</button>
                </template>
              </div>

              <div
                v-if="m.recalled"
                class="msg recalled-message"
                :class="[m.from === 'me' ? 'echoes-msg-user me' : 'echoes-msg-other other']"
                :data-message-id="m.id"
              >
                <span class="chat-avatar-column">
                  <span
                    class="avatar"
                    :class="m.from === 'me' ? 'echoes-avatar-user' : 'echoes-avatar-other'"
                    :data-avatar-frame-skin-id="messageAvatarFrameSkin(m)"
                    :style="m.from === 'other' ? { background: activeIsGroup ? (m.senderColor || active.color) : active.color } : {}"
                  >
                    <img v-if="m.from === 'other' && (activeIsGroup ? m.senderAvatarImage : avatarImageOf(active))" :src="activeIsGroup ? m.senderAvatarImage : avatarImageOf(active)" alt="" />
                    <img v-else-if="m.from === 'me' && meAvatarImage()" :src="meAvatarImage()" alt="" />
                    <template v-else>{{ m.from === 'me' ? '我' : (activeIsGroup ? (m.senderAvatar || '群') : active.avatar) }}</template>
                  </span>
                  <time class="chat-avatar-time">{{ avatarTimeLabel(m) }}</time>
                </span>
                <div class="message-content" @click.stop="toggleRecalledPeek(m)">
                  <div class="recall-message-stack">
                    <div class="bubble recalled recall-bubble" :class="[m.from === 'me' ? 'echoes-bubble-user' : 'echoes-bubble-other', { clickable: recalledCanPeek(m), expanded: isRecalledPeekOpen(m) }]">
                      <span class="recall-label">{{ m.from === 'me' ? '你' : '对方' }}撤回了一条消息</span>
                      <div v-if="isRecalledPeekOpen(m)" class="recall-peek-inline recall-inline-content">
                        <template v-if="hasCardRetraction(m)">
                          <span v-for="(segment, index) in retractedCardSegments(m)" :key="index" class="recall-peek-line">{{ segment }}</span>
                        </template>
                        <template v-else-if="isRecallBatchAggregate(m)">
                          <span v-for="(line, index) in recallBatchLines(m)" :key="index" class="recall-peek-line">{{ line }}</span>
                        </template>
                        <template v-else>
                          <span v-if="recalledPeekText(m)" class="recall-peek-text">{{ recalledPeekText(m) }}</span>
                          <SafeImage v-if="recalledPeekImage(m)" :src="recalledPeekImage(m)" alt="撤回的图片" class="recall-peek-image" />
                        </template>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div v-else-if="m.type === 'nudge'" class="nudge-row" :class="`status-skin-${settings.statusBubbleSkin}`" :data-message-id="m.id">
                <span>{{ m.text }}</span>
              </div>

              <div v-else-if="m.type === 'readReceipt'" class="nudge-row read-receipt-row" :class="`status-skin-${settings.statusBubbleSkin}`" :data-message-id="m.id">
                <span>{{ m.text }}</span>
              </div>

              <div
                v-else
                class="msg"
                :class="[
                  m.from === 'me' ? 'echoes-msg-user' : 'echoes-msg-other',
                  m.from === 'me' ? 'me' : 'other',
                  {
                    selecting: multiSelectMode,
                    selected: selectedMessageIds.includes(m.id),
                    'media-message': m.type === 'sticker' || m.type === 'photo' || m.type === 'media',
                    'transfer-message': m.type === 'transfer' || m.type === 'redpacket',
                    'gift-message': m.type === 'gift',
                    'has-msg-meta': messageSourceLabels(m).length > 0,
                  },
                ]"
                :data-message-id="m.id"
              >
                <span class="chat-avatar-column">
                <span
                  class="avatar"
                  :class="m.from === 'me' ? 'echoes-avatar-user' : 'echoes-avatar-other'"
                  :data-avatar-frame-skin-id="messageAvatarFrameSkin(m)"
                  :style="m.from === 'other' ? { background: activeIsGroup ? (m.senderColor || active.color) : active.color } : {}"
                >
                  <img
                    v-if="m.from === 'other' && (activeIsGroup ? m.senderAvatarImage : avatarImageOf(active))"
                    :src="activeIsGroup ? m.senderAvatarImage : avatarImageOf(active)"
                    alt=""
                  />
                  <img
                    v-else-if="m.from === 'me' && meAvatarImage()"
                    :src="meAvatarImage()"
                    alt=""
                  />
                  <template v-else>{{ m.from === 'me' ? '我' : (activeIsGroup ? (m.senderAvatar || '群') : active.avatar) }}</template>
                  <img
                    v-if="m.from === 'other' && (activeIsGroup ? m.senderAvatarFrame : active.avatarFrame)"
                    class="avatar-frame"
                    :src="activeIsGroup ? m.senderAvatarFrame : active.avatarFrame"
                    :style="avatarFrameStyle(activeIsGroup ? { avatarFrameOffsetX: m.senderAvatarFrameOffsetX, avatarFrameOffsetY: m.senderAvatarFrameOffsetY, avatarFrameScale: m.senderAvatarFrameScale } : active)"
                    alt=""
                  />
                  <img
                    v-else-if="m.from === 'me' && settings.userAvatarFrame"
                    class="avatar-frame"
                    :src="settings.userAvatarFrame"
                    :style="avatarFrameStyle({ avatarFrameOffsetX: settings.userAvatarFrameOffsetX, avatarFrameOffsetY: settings.userAvatarFrameOffsetY, avatarFrameScale: settings.userAvatarFrameScale })"
                    alt=""
                  />
                </span>
                <time class="chat-avatar-time">{{ avatarTimeLabel(m) }}</time>
                </span>
                <span v-if="activeIsGroup && m.from === 'other'" class="msg-sender">{{ m.senderName }}</span>
                <span v-if="m.forwarded" class="forwarded-tag">转发</span>

                <div
                  class="message-content"
                  @click.stop="handleMessageContentClick(m)"
                  @contextmenu.prevent.stop="handleMessageContentClick(m)"
                >
                  <div v-if="hasCardRetraction(m)" class="recall-message-stack card-recall-stack">
                    <div v-if="liveCardText(m)" class="bubble" :class="m.from === 'me' ? 'echoes-bubble-user' : 'echoes-bubble-other'">
                      {{ liveCardText(m) }}
                    </div>
                    <div
                      class="bubble recalled recall-bubble"
                      :class="[m.from === 'me' ? 'echoes-bubble-user' : 'echoes-bubble-other', { clickable: recalledCanPeek(m), expanded: isRecalledPeekOpen(m) }]"
                      @click.stop="toggleRecalledPeek(m)"
                    >
                      <span class="recall-label">{{ m.from === 'me' ? '你' : '对方' }}撤回了一条消息</span>
                      <div v-if="isRecalledPeekOpen(m)" class="recall-peek-inline recall-inline-content">
                        <span v-for="(segment, index) in retractedCardSegments(m)" :key="index" class="recall-peek-line">{{ segment }}</span>
                      </div>
                    </div>
                  </div>

                  <!-- 世界感知字卡 -->
                  <div v-else-if="m.wcard" class="message-bubble-wrap world-sense-card-wrap">
                    <div class="bubble cjw-card" :class="m.from === 'me' ? 'echoes-bubble-user' : 'echoes-bubble-other'">
                      <div class="cjw-hd">
                        <span class="cjw-t">世界感知</span>
                        <span class="cjw-who">{{ m.wcard.who || senderNameFor(m) }}</span>
                        <span class="cjw-at">{{ worldSenseCardTime(m.wcard.at) }}</span>
                      </div>
                      <div class="cjw-ta">
                        <div v-for="(row, index) in (m.wcard.ta || [])" :key="'ta-' + index" class="cjw-row">
                          <span class="cjw-k">{{ row.k }}</span><span class="cjw-v">{{ row.v }}</span>
                        </div>
                      </div>
                      <div v-if="(m.wcard.you || []).length" class="cjw-you">
                        <div class="cjw-shd"><b>你</b><i>TA 读到的你</i></div>
                        <div v-for="(row, index) in (m.wcard.you || [])" :key="'you-' + index" class="cjw-row">
                          <span class="cjw-k">{{ row.k }}</span><span class="cjw-v">{{ row.v }}</span>
                        </div>
                      </div>
                      <div v-if="m.wcard.say" class="cjw-say">
                        <p class="cjw-say-t">{{ m.wcard.say }}</p>
                        <p class="cjw-say-at">TA 读你时说的 · {{ worldSenseCardTime(m.wcard.sayAt) }}</p>
                      </div>
                    </div>
                    <span v-if="messageSourceLabels(m).length" class="msg-meta msg-meta-inline">
                      <span v-for="label in messageSourceLabels(m)" :key="label" class="msg-source">{{ label }}</span>
                    </span>
                  </div>

                  <!-- 日历留言卡 -->
                  <div v-else-if="m.cal" class="message-bubble-wrap calendar-card-wrap">
                    <div class="bubble cal-card" :class="m.from === 'me' ? 'echoes-bubble-user' : 'echoes-bubble-other'">
                      <div class="calc-hd"><span class="calc-t">日历留言</span><span v-if="m.cal.at" class="calc-at">{{ calendarCardTime(m.cal.at) }}</span></div>
                      <div class="calc-bd">
                        <div v-if="m.cal.t" class="calc-mood"><span class="calc-emj">{{ m.cal.e || '' }}</span><span class="calc-mword">今天的心情是「{{ m.cal.t }}」</span></div>
                        <p v-if="m.cal.note" class="calc-note">{{ m.cal.note }}</p>
                        <p v-for="(card, index) in (m.cal.cards || [])" :key="'cal-' + index" class="calc-note calc-cardline">{{ card }}</p>
                      </div>
                    </div>
                    <span v-if="messageSourceLabels(m).length" class="msg-meta msg-meta-inline">
                      <span v-for="label in messageSourceLabels(m)" :key="label" class="msg-source">{{ label }}</span>
                    </span>
                  </div>

                  <!-- 一起听邀请卡 -->
                  <div v-else-if="m.type === 'listenInvite'" class="message-bubble-wrap listen-invite-wrap">
                    <div class="bubble listen-invite-bubble" :class="m.from === 'me' ? 'echoes-bubble-user' : 'echoes-bubble-other'" @click.stop="go('music')">
                      <div class="listen-invite-head">
                        <span class="listen-invite-icon" aria-hidden="true">♪</span>
                        <span class="listen-invite-copy">
                          <strong>{{ m.from === 'me' ? '邀请一起听歌' : '想和你一起听歌' }}</strong>
                          <small>{{ listenInviteTrackLine(m) }}</small>
                        </span>
                      </div>
                      <p class="listen-invite-status">{{ listenInviteStatusText(m) }}</p>
                      <div v-if="isListenInviteWaiting(m) && m.from === 'other'" class="listen-invite-actions">
                        <button type="button" class="primary" @click.stop="answerListenInviteFromMessage(m, 'accepted')">同意</button>
                        <button type="button" @click.stop="answerListenInviteFromMessage(m, 'later')">等会儿</button>
                        <button type="button" @click.stop="answerListenInviteFromMessage(m, 'declined')">拒绝</button>
                      </div>
                      <div v-else-if="isListenInviteWaiting(m) && m.from === 'me'" class="listen-invite-actions">
                        <button type="button" @click.stop="cancelListenInviteFromMessage(m)">取消邀请</button>
                      </div>
                    </div>
                    <span v-if="messageSourceLabels(m).length" class="msg-meta msg-meta-inline">
                      <span v-for="label in messageSourceLabels(m)" :key="label" class="msg-source">{{ label }}</span>
                    </span>
                  </div>

                  <!-- 联系人推歌卡 -->
                  <div v-else-if="m.type === 'songPush'" class="message-bubble-wrap song-push-wrap">
                    <div class="bubble song-push-bubble" :class="m.from === 'me' ? 'echoes-bubble-user' : 'echoes-bubble-other'">
                      <button
                        type="button"
                        class="song-push-card"
                        :title="m.text || ''"
                        :aria-label="m.text || ('播放《' + (m.trackName || '歌曲') + '》')"
                        @click.stop="playPushedSong(m)"
                      >
                        <span class="song-push-cover">
                          <SafeImage v-if="m.cover" :src="m.cover" alt="" />
                          <template v-else>♪</template>
                        </span>
                        <span class="song-push-copy">
                          <small>{{ m.from === 'me' ? '我推了一首' : 'TA 推了一首' }}</small>
                          <strong>{{ m.trackName || '未命名歌曲' }}</strong>
                          <em>{{ m.artist || '未知歌手' }}</em>
                        </span>
                        <span class="song-push-play" aria-hidden="true">▶</span>
                      </button>
                    </div>
                    <span v-if="messageSourceLabels(m).length" class="msg-meta msg-meta-inline">
                      <span v-for="label in messageSourceLabels(m)" :key="label" class="msg-source">{{ label }}</span>
                    </span>
                  </div>

                  <!-- 通话记录：点击重新拨打，不按字卡气泡处理 -->
                  <div v-else-if="m.type === 'call'" class="message-bubble-wrap call-function-wrap">
                    <button
                      type="button"
                      class="call-function-card"
                      :class="[`call-kind-${callKindFromMessage(m)}`, `transfer-skin-${settings.transferCardSkin}`]"
                      @click.stop="redialCallMessage(m)"
                    >
                      <span class="call-function-icon" aria-hidden="true">{{ callKindFromMessage(m) === 'video' ? '▹' : '☎' }}</span>
                      <span class="call-function-copy">
                        <strong>{{ m.text }}</strong>
                        <small>点击重新拨打</small>
                      </span>
                    </button>
                  </div>

                  <!-- 问问他：问答卡 -->
                  <div v-else-if="m.type === 'ask'" class="message-bubble-wrap ask-message-wrap">
                    <AskMessageCard :message="m" :partner-name="activeIsGroup ? (m.senderName || nameOf(active)) : nameOf(active)" />
                  </div>

                  <!-- 文本气泡 -->
                  <div
                    v-else-if="!m.type || m.type === 'text' || m.type === 'voice'"
                    class="message-bubble-wrap"
                  >
                    <div class="bubble" :class="m.from === 'me' ? 'echoes-bubble-user' : 'echoes-bubble-other'">
                      <button
                        v-if="quoteModelForMessage(m)"
                        class="quoted-message"
                        type="button"
                        @click.stop="jumpToQuotedMessage(quoteModelForMessage(m))"
                      >
                        <strong>{{ quoteLeadForMessage(m) }}</strong>
                        <SafeImage v-if="quoteModelForMessage(m).image" :src="quoteModelForMessage(m).image" alt="引用的图片" class="quote-thumb" />
                        <span v-if="quoteModelForMessage(m).text">{{ quoteModelForMessage(m).text }}</span>
                      </button>
                      <template v-if="m.text">{{ m.text }}</template>
                      <template v-else-if="rawMessageSourceLabels(m).includes('世界感知')">世界感知卡 · 旧记录内容缺失</template>
                    </div>
                    <span v-if="messageSourceLabels(m).length" class="msg-meta msg-meta-inline">
                      <span v-for="label in messageSourceLabels(m)" :key="label" class="msg-source">{{ label }}</span>
                    </span>
                  </div>

                <button
                  v-else-if="m.type === 'wishOrder'"
                  class="wish-order-message-card"
                  type="button"
                  @click.stop="openWishOrderMessage(m)"
                >
                  <span class="wish-order-message-head"><b>许愿订单</b><small>{{ wishMessageStatusLabel(m.wishOrder?.status) }}</small></span>
                  <strong>我想要这个！</strong>
                  <span class="wish-order-message-items">{{ wishMessageSummary(m) }}</span>
                  <span class="wish-order-message-foot"><time>{{ formatWishDate(m.wishOrder?.createdAt) }}</time><em>{{ formatWishPrice(m.wishOrder?.total) }}</em></span>
                </button>
                <div v-else-if="m.type === 'media'" class="combined-media-message">
                  <SafeImage
                    v-for="(item, index) in (m.media || [])"
                    :key="`${m.id}-media-${index}`"
                    :src="item.src"
                    :alt="item.kind === 'sticker' ? '表情包' : '图片'"
                    class="combined-media-item message-url-image"
                    @click.stop="openPhotoPreview(item)"
                  />
                </div>
                <div v-else-if="m.type === 'sticker'" class="sticker-message">
                  <SafeImage :src="m.src" alt="表情包" class="message-url-image" />
                </div>

                <!-- 转账：和普通字卡一样左右对齐，转账卡与通话信息共用皮肤 -->
                <div v-else-if="m.type === 'transfer' || m.type === 'redpacket'" class="message-bubble-wrap transfer-message-wrap">
                  <button
                    type="button"
                    class="transfer-bubble"
                    :class="[
                      `transfer-skin-${settings.transferCardSkin}`,
                      {
                        opened: transferStatusOf(m) === 'received',
                        expired: transferStatusOf(m) === 'returned' || transferStatusOf(m) === 'expired',
                      },
                    ]"
                    @click.stop="openTransferDetail(m)"
                  >
                    <span class="transfer-bubble-head">
                      <span class="transfer-bubble-label"><LineGlyph type="transfer" /> 转账</span>
                      <span class="transfer-bubble-status">{{ transferStatusLabel(m) }}</span>
                    </span>
                    <span class="transfer-bubble-amount">¥{{ transferAmountText(m) }}</span>
                    <span class="transfer-bubble-divider" aria-hidden="true"></span>
                    <span class="transfer-bubble-note">{{ transferNoteText(m) }}</span>
                    <span class="transfer-bubble-side">{{ transferSideLabel(m) }} 发出</span>
                  </button>
                </div>

                                <!-- 图片：套用发起方气泡角饰 -->
                <div
                  v-else-if="m.type === 'photo'"
                  class="decorated-card"
                  :class="m.from === 'me' ? 'from-me' : 'from-other'"
                >
                  <div class="echoes-photo-card photo-card">
                    <SafeImage :src="m.src" :alt="m.text" class="message-url-image" @click.stop="openPhotoPreview(m)" />
                    <div class="photo-caption">{{ m.text }}</div>
                  </div>
                </div>

                <!-- 位置：套用发起方气泡角饰 -->
                <div
                  v-else-if="m.type === 'location'"
                  class="decorated-card"
                  :class="m.from === 'me' ? 'from-me' : 'from-other'"
                >
                  <div class="echoes-location-card mini-card">
                    <div class="mini-kicker">位置</div>
                    <div class="mini-title">{{ m.text }}</div>
                  </div>
                </div>

                <!-- 文件：文档里的 .echoes-file-card -->
                <div v-else-if="m.type === 'file'" class="echoes-file-card mini-card">
                  <div class="mini-kicker">文件</div>
                  <div class="mini-title">{{ m.text }}</div>
                  <div class="mini-sub">12 KB</div>
                </div>

                <template v-else-if="m.type === 'gift'">
                  <div v-if="settings.giftCardVersion === 'new'" class="message-bubble-wrap gift-list-wrap">
                    <button type="button" class="gift-row" aria-haspopup="dialog" @click.stop="openGiftDetail(m)">
                      <span class="gift-thumb" :style="{ background: GIFT_CAT_COLOR[m.giftCat] || GIFT_CAT_COLOR.default }">
                        <SafeImage v-if="m.giftImg" :src="m.giftImg" alt="礼物图片" />
                        <template v-else>{{ m.giftEmoji || '🎁' }}</template>
                      </span>
                      <span class="gift-main">
                        <span class="gift-title">{{ giftCardTitle(m) }}</span>
                        <span class="gift-sub">{{ m.giftName || m.text || '礼物' }}</span>
                      </span>
                      <span class="gift-foot">
                        <span class="gift-note" :class="{ 'is-empty': !giftNoteOf(m) }">{{ giftNoteOf(m) || '没有留言' }}</span>
                        <span class="gift-status" :data-status="giftStatusOf(m)">{{ giftStatusLabel(m) }}</span>
                      </span>
                    </button>
                  </div>
                  <div v-else class="message-bubble-wrap gift-old-wrap">
                    <div class="msg-gift">
                      <div class="msg-gift-card">
                      <div class="msg-gift-emoji" :style="{ background: GIFT_CAT_COLOR[m.giftCat] || GIFT_CAT_COLOR.default }">
                        <SafeImage v-if="m.giftImg" class="msg-gift-img message-url-image" :src="m.giftImg" alt="礼物图片" />
                        <template v-else>{{ m.giftEmoji || '🎁' }}</template>
                      </div>
                      <div class="msg-gift-name">{{ m.giftName || m.text || '礼物' }}</div>
                      <div class="msg-gift-divider"></div>
                      <div class="msg-gift-wish">“{{ m.giftWish || m.note || '一点心意' }}”</div>
                      <div class="msg-gift-foot">
                        <span class="mg-side-group">
                          <span class="mg-side">{{ m.from === 'me' ? (m.giftRecipientName ? `我 送给 ${m.giftRecipientName}` : '我 送出') : (m.giftSelf ? 'TA 自己买的' : 'TA 送来') }}</span>
                          <time class="mg-time">{{ avatarTimeLabel(m) }}</time>
                        </span>
                          <span class="msg-gift-price">¥{{ Number(m.giftPrice || 0).toFixed(2) }}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </template>

                  <span v-if="multiSelectMode" class="msg-select-mark" :class="{ active: selectedMessageIds.includes(m.id) }">
                    {{ selectedMessageIds.includes(m.id) ? '✓' : '○' }}
                  </span>
                  <span
                    v-if="messageSourceLabels(m).length && m.type && m.type !== 'text' && !['songPush', 'listenInvite'].includes(m.type)"
                    class="msg-meta for-other"
                  >
                    <span v-for="label in messageSourceLabels(m)" :key="label" class="msg-source">{{ label }}</span>
                  </span>
                </div>
              </div>
              </div>
            </template>
          </div>

          <div v-if="quoteTarget" class="quote-compose">
            <div>
              <strong>{{ quoteLeadForBy(quoteTarget.quoteBy) }}</strong>
              <SafeImage v-if="quoteTarget.image" :src="quoteTarget.image" alt="引用的图片" class="quote-compose-thumb" />
              <span>{{ quoteTarget.quote }}</span>
            </div>
            <button type="button" aria-label="取消引用" @click="quoteTarget = null">×</button>
          </div>

          <div v-if="batchSendMode" class="batch-send-queue">
            <div class="batch-queue-head">
              <div>
                <strong>发多条</strong>
                <span>{{ stagedOutgoingMessages.length }} 条已预存</span>
              </div>
              <button type="button" aria-label="退出发多条" @click="toggleBatchSendMode">×</button>
            </div>

            <div v-if="stagedOutgoingMessages.length" class="batch-queue-list">
              <div v-for="(item, index) in stagedOutgoingMessages" :key="item.id" class="batch-queue-item">
                <span class="batch-queue-index">{{ index + 1 }}</span>
                <img
                  v-if="item.payload.type === 'photo' || item.payload.type === 'sticker'"
                  :src="item.payload.src"
                  alt=""
                />
                <span class="batch-queue-text">{{ outgoingPreview(item.payload) }}</span>
                <button type="button" aria-label="移除预存消息" @click="removeStagedMessage(item.id)">×</button>
              </div>
            </div>
            <div v-else class="batch-queue-empty">输入消息后会先预存在这里，不会立即发出。</div>

            <div class="batch-queue-actions">
              <button type="button" :disabled="batchSending || !stagedOutgoingMessages.length" @click="clearStagedMessages">清空</button>
              <button class="primary" type="button" :disabled="batchSending || !stagedOutgoingMessages.length" @click="sendStagedMessages">
                {{ batchSending ? '发送中…' : '发送预存消息' }}
              </button>
            </div>
          </div>

          <form class="echoes-input-area chat-input-area" @submit.prevent="send">
            <button class="sticker-btn" type="button" aria-label="表情包" @click.stop="toggleStickerPanel">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M5 4.5h14v9.5l-5 5H5A1.5 1.5 0 0 1 3.5 17.5V6A1.5 1.5 0 0 1 5 4.5Z" />
                <path d="M19 14h-4a1 1 0 0 0-1 1v4" />
                <circle cx="8.5" cy="10" r=".7" fill="currentColor" stroke="none" />
                <circle cx="15.5" cy="10" r=".7" fill="currentColor" stroke="none" />
                <path d="M9 13.5c1.6 1.1 4.4 1.1 6 0" />
              </svg>
            </button>
            <textarea
              ref="chatField"
              class="echoes-chat-input chat-field"
              rows="1"
              maxlength="200"
              @input="handleComposerInput"
              @focus="onComposerFocus"
              @keydown.enter="handleComposerEnter"
              @compositionstart="handleComposerCompositionStart"
              @compositionend="handleComposerCompositionEnd"
            ></textarea>
            <button class="chat-send-btn" type="submit" aria-label="发送" title="发送" :disabled="!composerHasText">
              ✈
            </button>
            <button
              class="chat-more-btn"
              type="button"
              aria-label="让对方主动发消息"
              title="让对方主动发消息"
              @click.stop="makeProactive"
            ><span class="proactive-dots" aria-hidden="true"><i></i><i></i><i></i></span></button>
            <button
              class="plus-btn"
              type="button"
              aria-label="更多功能"
              :class="{ open: menuOpen }"
              @click.stop="toggleMenu"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
          </form>

          <!-- 微信式：输入框下方整块向下展开 -->
          <transition name="tool-slide">
            <div v-if="menuOpen" class="tool-panel">
              <div v-if="chatToolItems.length" class="tool-grid">
                <div v-for="(page, pageIndex) in chatToolPages" :key="pageIndex" class="tool-page">
                  <button
                    v-for="tool in page"
                    :key="tool.id"
                    class="tool-item"
                    type="button"
                    :class="{ active: tool.active }"
                    :aria-label="tool.label"
                    @click="tool.action()"
                  >
                    <span class="tool-tile"><LineGlyph :type="tool.icon" /></span>
                    <span class="tool-label">{{ tool.label }}</span>
                  </button>
                </div>
              </div>
              <div v-else class="tool-empty">聊天工具已全部关闭，可在「设置 → 聊天工具」中重新开启。</div>
              <input ref="photoInput" class="hidden-file" type="file" accept="image/*" multiple style="display: none" @change="onPhotoFiles" />
            </div>
          </transition>

          <transition name="tool-slide">
            <section v-if="activeTool" class="chat-tool-workbench">
              <header class="chat-tool-head"><div><strong>{{ activeTool.label }}</strong><span>{{ activeTool.hint }}</span></div><button type="button" aria-label="关闭工具" @click="closeChatTool">×</button></header>

              <DecisionToolPanel
                v-if="activeChatTool === 'decision'"
                :conversation-id="active?.id || ''"
                :is-group="activeIsGroup"
                :members="groupMembersForTools"
                @close="closeChatTool"
              />

              <div v-else-if="activeChatTool === 'search'" class="chat-tool-body">
                <div class="chat-tool-grid search-grid"><label><span>关键词</span><input v-model="searchKeyword" type="search" placeholder="搜索聊天内容" /></label><label><span>开始日期</span><input v-model="searchFrom" type="date" /></label><label><span>结束日期</span><input v-model="searchTo" type="date" /></label></div>
                <div class="search-result-list"><button v-for="message in chatSearchResults" :key="message.id" type="button" @click="jumpToSearchResult(message)"><span>{{ message.from === 'me' ? '我' : senderNameFor(message) }}</span><strong>{{ messageText(message) }}</strong><small>{{ new Date(Number(message.createdAt) || Date.now()).toLocaleString('zh-CN') }}</small></button><div v-if="(searchKeyword || searchFrom || searchTo) && !chatSearchResults.length" class="tool-empty">没有找到匹配记录</div></div>
              </div>
            </section>
          </transition>
          <teleport to="body">
            <AskToolPanel
              v-if="activeChatTool === 'ask'"
              :conversation-id="active?.id || ''"
              :is-group="activeIsGroup"
              :partner-name="nameOf(active)"
              @close="closeChatTool"
              @notice="flashChatNotice"
            />
          </teleport>
          <teleport to="body">
            <div v-if="callChooserOpen" class="sms-modal-layer clean-modal-layer" @click.self="callChooserOpen = false">
              <div class="call-kind-card">
                <header><strong>给 {{ nameOf(active) }} 打电话</strong><button type="button" aria-label="关闭" @click="callChooserOpen = false">×</button></header>
                <p>选择一种通话方式</p>
                <div class="call-kind-actions">
                  <button type="button" @click="chooseCallKind('voice')"><span>☎</span><b>语音通话</b></button>
                  <button type="button" @click="chooseCallKind('video')"><span>▣</span><b>视频通话</b></button>
                </div>
              </div>
            </div>
          </teleport>

          <ContactSettingsDialog
            :open="contactSettingsOpen"
            :contact="activeIsGroup ? null : active"
            @close="contactSettingsOpen = false"
            @deleted="handleContactSettingsDeleted"
          />

          <StickerPickerDialog
            :open="stickerOpen"
            @close="stickerOpen = false"
            @select="sendSticker"
          />

          <teleport to="body">
            <transition name="fade">
              <div v-if="photoPreviewSrc" class="photo-preview-layer" @click.self="photoPreviewSrc = ''">
                <button class="photo-preview-close" type="button" aria-label="关闭照片预览" @click="photoPreviewSrc = ''">×</button>
                <SafeImage :src="photoPreviewSrc" alt="照片预览" class="photo-preview-image" />
              </div>
            </transition>
          </teleport>

          <teleport to="body">
            <transition name="fade">
              <div v-if="nudgeOpen" class="nudge-layer" @click.self="nudgeOpen = false">
                <section class="nudge-card" role="dialog" aria-modal="true" aria-label="拍一拍">
                  <header class="nudge-head">
                    <div>
                      <strong>拍一拍</strong>
                      <span>选择文案和符号</span>
                    </div>
                    <button type="button" aria-label="关闭拍一拍" @click="nudgeOpen = false">×</button>
                  </header>
                  <label v-if="activeIsGroup" class="nudge-group-target">
                    <span>拍一拍对象</span>
                    <select v-model="nudgeGroupContactId">
                      <option v-for="member in groupMembersForTools" :key="member.id" :value="member.id">{{ nameOf(member) }}</option>
                    </select>
                  </label>


                  <div class="nudge-section">
                    <span class="nudge-label">选择文案</span>
                    <div class="nudge-options nudge-text-options">
                      <button
                        v-for="item in visibleNudgeTexts"
                        :key="item"
                        type="button"
                        :class="{ active: nudgeText === item }"
                        @click="nudgeText = item"
                      >
                        {{ item }}
                      </button>
                    </div>
                    <div v-if="nudgeTextPageCount > 1" class="nudge-pager">
                      <button type="button" @click="changeNudgeTextPage(-1)">上一页</button>
                      <span>{{ nudgeTextPage + 1 }} / {{ nudgeTextPageCount }}</span>
                      <button type="button" @click="changeNudgeTextPage(1)">下一页</button>
                    </div>
                    <div class="nudge-custom-text">
                      <input
                        v-model="customNudgeTextInput"
                        type="text"
                        maxlength="80"
                        placeholder="例：轻轻咬了一口你的脸。"
                        @keydown.enter.prevent="addCustomNudgeText"
                      />
                      <button type="button" @click="addCustomNudgeText">添加</button>
                    </div>
                  </div>

                  <div class="nudge-section">
                    <span class="nudge-label">选择符号</span>
                    <div class="nudge-options nudge-symbol-options">
                      <button
                        v-for="symbol in nudgeSymbols"
                        :key="symbol"
                        type="button"
                        :class="{ active: nudgeSymbol === symbol }"
                        @click="nudgeSymbol = symbol"
                      >
                        {{ symbol }}
                      </button>
                    </div>
                    <div class="nudge-custom-symbol">
                      <input
                        v-model="customNudgeSymbolInput"
                        type="text"
                        maxlength="8"
                        placeholder="添加自定义符号"
                        @keydown.enter.prevent="addCustomNudgeSymbol"
                      />
                      <button type="button" @click="addCustomNudgeSymbol">添加</button>
                    </div>
                  </div>

                  <div class="nudge-preview">{{ nudgePreview }}</div>

                  <div class="nudge-actions">
                    <button type="button" @click="nudgeOpen = false">取消</button>
                    <button class="primary" type="button" :disabled="!nudgeText.trim()" @click="confirmNudge">发送</button>
                  </div>
                </section>
              </div>
            </transition>
          </teleport>

          <TransferPanel
            :open="sheet === 'transfer'"
            :contact-id="activeIsGroup ? '' : active?.id || ''"
            :contact-name="nameOf(active)"
            :is-group="activeIsGroup"
            :recipients="popupRecipients"
            @close="sheet = null"
            @send="sendTransfer"
          />
          <GiftMarketPanel
            :open="sheet === 'gift'"
            :contact-name="nameOf(active)"
            :is-group="activeIsGroup"
            :recipients="popupRecipients"
            @close="sheet = null"
            @send="sendGiftFromPanel"
          />
        </template>

                <div v-else class="chat-empty">
          <div class="seal">🦭</div>
          <div>从左边选一个会话开始</div>
        </div>
      </div>
    </div>


    <teleport to="body">
      <div v-if="groupCreateOpen" class="sms-modal-layer" @click.self="groupCreateOpen = false">
        <div class="sms-modal-card">
          <h3>发起群聊</h3>
          <input v-model="groupName" type="text" maxlength="30" placeholder="群组名称" />
          <div class="member-select">
            <label v-for="contact in contacts" :key="contact.id">
              <input
                type="checkbox"
                :checked="selectedMemberIds.includes(contact.id)"
                @change="toggleMember(contact.id)"
              />
              <span>{{ contact.note || contact.name }}</span>
            </label>
          </div>
          <div class="sms-modal-actions">
            <button type="button" @click="groupCreateOpen = false">取消</button>
            <button type="button" :disabled="selectedMemberIds.length < 2" @click="createGroupChat">创建群聊</button>
          </div>
        </div>
      </div>
    </teleport>

    <teleport to="body">
      <div v-if="optionsOpen && optionsTarget" class="sms-modal-layer" @click.self="optionsOpen = false">
        <div class="sms-modal-card">
          <h3>聊天设置</h3>
          <template v-if="optionsTarget.kind === 'group' && groupDraft">
            <div class="group-avatar-editor">
              <span class="group-avatar-preview"><img v-if="groupDraft.avatarImage" :src="groupDraft.avatarImage" alt="" /><template v-else>群</template></span>
              <label class="modal-file-button">上传群头像<input type="file" accept="image/*" @change="pickGroupAvatar" /></label>
            </div>
          </template>
          <div class="option-row">
            <span>置顶会话</span>
            <button type="button" :class="{ active: optionsTarget.pinned }" @click="togglePinned">{{ optionsTarget.pinned ? '已置顶' : '置顶' }}</button>
          </div>
          <div class="option-row">
            <span>消息免打扰</span>
            <button type="button" :class="{ active: optionsTarget.muted }" @click="toggleMuted">{{ optionsTarget.muted ? '已开启' : '关闭' }}</button>
          </div>

          <template v-if="optionsTarget.kind === 'group' && groupDraft">

            <div class="group-member-manager">
              <div class="group-member-manager-head">
                <strong>群成员</strong>
                <span>含我共 {{ (groupDraft.memberIds?.length || 0) + 1 }} 人</span>
              </div>
              <div class="member-select group-member-choices">
                <label v-for="contact in contacts" :key="contact.id">
                  <input
                    type="checkbox"
                    :checked="groupDraft.memberIds?.includes(contact.id)"
                    @change="toggleGroupDraftMember(contact.id)"
                  />
                  <span>{{ nameOf(contact) }}</span>
                  <small>{{ groupDraft.memberIds?.includes(contact.id) ? '已在群内' : '点击邀请' }}</small>
                </label>
              </div>
              <p class="group-member-hint">勾选联系人即可邀请入群；取消勾选会将该联系人移出群聊。</p>
            </div>
            <input v-model="groupDraft.name" type="text" maxlength="30" placeholder="修改群名" />
            <input v-model="groupDraft.chatBackground" type="text" placeholder="群聊背景图片链接" />
            <div class="sms-modal-actions left">
              <label class="modal-file-button">
                上传群聊背景
                <input type="file" accept="image/*" @change="pickGroupBackground" />
              </label>
            </div>
            <div
              v-if="groupDraft.chatBackground"
              class="group-bg-preview"
              :style="groupBgStyle()"
            ></div>
            <label v-if="groupDraft.chatBackground" class="group-opacity">
              <span>背景不透明度</span>
              <input v-model.number="groupDraft.chatBackgroundOpacity" type="range" min="0" max="100" />
              <strong>{{ groupDraft.chatBackgroundOpacity }}%</strong>
            </label>
            <div class="group-settings-danger">
              <button type="button" @click="removeSelectedGroup">解散并删除群聊</button>
            </div>
            <div class="sms-modal-actions">
              <button type="button" @click="optionsOpen = false">取消</button>
              <button type="button" @click="saveGroupOptions">保存群设置</button>
            </div>
          </template>
        </div>
      </div>
    </teleport>

    <teleport to="body">
      <div v-if="groupCallPickerOpen" class="sms-modal-layer" @click.self="groupCallPickerOpen = false">
        <div class="sms-modal-card group-call-picker">
          <h3>发起{{ groupCallTitle }}</h3>
          <p class="group-call-hint">选择要在群聊里呼叫的成员</p>
          <div class="member-select group-call-member-select">
            <label v-for="member in groupMembersForTools" :key="member.id">
              <input
                type="checkbox"
                :checked="groupCallSelectedIds.includes(member.id)"
                @change="toggleGroupCallMember(member.id)"
              />
              <span>{{ nameOf(member) }}</span>
            </label>
          </div>
          <div class="sms-modal-actions">
            <button type="button" @click="groupCallPickerOpen = false">取消</button>
            <button type="button" :disabled="!groupCallSelectedIds.length" @click="confirmGroupCall">
              呼叫 {{ groupCallSelectedIds.length }} 人
            </button>
          </div>
        </div>
      </div>
    </teleport>

    <teleport to="body">
      <div v-if="groupCallPanelOpen && activeGroupCall" class="sms-modal-layer" @click.self="groupCallPanelOpen = false">
        <div class="sms-modal-card group-call-manager">
          <div class="group-call-manager-head">
            <div>
              <h3>{{ activeGroup.name }}</h3>
              <p>{{ groupCallTitle }} · {{ activeGroupCall.status }}</p>
            </div>
            <strong>{{ groupCallParticipantCount }} 人</strong>
          </div>
          <div class="group-call-member-list">
            <div v-for="member in groupMembersForTools" :key="member.id" class="group-call-member-row">
              <span class="group-call-member-avatar" :style="{ background: member.color }">
                <img v-if="member.avatarImage" :src="member.avatarImage" alt="" />
                <template v-else>{{ member.avatar }}</template>
              </span>
              <span>{{ nameOf(member) }}</span>
              <b :class="{ online: activeGroupCall.joinedMemberIds.includes(member.id) }">
                {{ activeGroupCall.joinedMemberIds.includes(member.id) ? '通话中' : '未加入' }}
              </b>
            </div>
          </div>
          <div class="group-call-manager-actions">
            <button v-if="!activeGroupCall.userJoined" type="button" class="join" @click="joinActiveGroupCall">加入通话</button>
            <button v-else type="button" class="leave" @click="leaveActiveGroupCall">退出通话</button>
            <button type="button" class="end" @click="endActiveGroupCall">结束群通话</button>
          </div>
        </div>
      </div>
    </teleport>

  <teleport to="body">
    <div id="cjPopMask" class="cj-pop-mask" hidden @click="cjPopClose"></div>
    <div id="cjPop" class="cj-pop" role="dialog" aria-label="世界感知速览" hidden>
      <div class="cj-pop-head">
        <span class="cj-pop-t">世界感知</span>
        <span class="cj-pop-who" id="cjPopWho"></span>
        <button type="button" class="cj-pop-x" id="cjPopClose" aria-label="关闭" @click="cjPopClose">×</button>
      </div>
      <div class="cj-pop-body" id="cjPopBody"></div>
      <button type="button" class="cj-pop-more" id="cjPopMore" @click="cjPopClose(); go('worldSense')">打开完整世界感知</button>
    </div>
  </teleport>

  <teleport to="body">
    <transition name="gift-sheet">
      <div v-if="giftDetailMessage" class="gift-sheet-layer" @click.self="closeGiftDetail">
        <section class="gift-sheet" role="dialog" aria-modal="true" aria-labelledby="giftSheetTitle">
          <div class="sheet-grab" aria-hidden="true"></div>
          <header class="sheet-head">
            <h2 id="giftSheetTitle">商品详情</h2>
            <button type="button" class="sheet-close" aria-label="关闭" @click="closeGiftDetail">×</button>
          </header>
          <div class="detail-card">
            <span class="detail-thumb" :style="{ background: GIFT_CAT_COLOR[giftDetailMessage.giftCat] || GIFT_CAT_COLOR.default }">
              <SafeImage v-if="giftDetailMessage.giftImg" :src="giftDetailMessage.giftImg" alt="礼物图片" />
              <template v-else>{{ giftDetailMessage.giftEmoji || '🎁' }}</template>
            </span>
            <div class="detail-main">
              <p class="detail-name">{{ giftDetailMessage.giftName || giftDetailMessage.text || '礼物' }}</p>
              <p class="detail-price">¥{{ Number(giftDetailMessage.giftPrice || 0).toFixed(2) }}</p>
              <p class="detail-label">商品介绍：</p>
              <p class="detail-desc">{{ giftDetailMessage.giftDesc || giftDetailMessage.giftWish || '一份送给你的心意' }}</p>
            </div>
          </div>
          <div class="detail-info">
            <div class="row"><span>赠送人：</span><b>{{ giftSenderLabel(giftDetailMessage) }}</b></div>
            <div class="row"><span>状态：</span><b>{{ giftStatusLabel(giftDetailMessage) }}</b></div>
          </div>
          <p class="detail-note-label">备注</p>
          <div class="detail-note" :class="{ 'is-empty': !giftNoteOf(giftDetailMessage) }">{{ giftNoteOf(giftDetailMessage) || '对方没有留下备注' }}</div>
          <div class="sheet-actions" :class="{ 'is-single': !canRespondToGift(giftDetailMessage) }">
            <template v-if="canRespondToGift(giftDetailMessage)">
              <button type="button" class="btn" @click="respondGift('rejected')">拒收礼物</button>
              <button type="button" class="btn primary" @click="respondGift('accepted')">接收礼物</button>
            </template>
            <button v-else type="button" class="btn primary" @click="closeGiftDetail">完成</button>
          </div>
        </section>
      </div>
    </transition>
  </teleport>

  <teleport to="body">
    <transition name="gift-sheet">
      <div v-if="transferDetailMessage" class="gift-sheet-layer" @click.self="closeTransferDetail">
        <section class="gift-sheet transfer-sheet" role="dialog" aria-modal="true" aria-labelledby="transferSheetTitle">
          <div class="sheet-grab" aria-hidden="true"></div>
          <header class="sheet-head">
            <h2 id="transferSheetTitle">转账详情</h2>
            <button type="button" class="sheet-close" aria-label="关闭" @click="closeTransferDetail">×</button>
          </header>
          <div class="detail-card transfer-detail-card">
            <span class="detail-thumb transfer-detail-icon">
              <LineGlyph type="transfer" />
            </span>
            <div class="detail-main">
              <p class="detail-name">转账</p>
              <p class="detail-price transfer-detail-amount">¥{{ transferAmountText(transferDetailMessage) }}</p>
              <p class="detail-label">转账留言：</p>
              <p class="detail-desc">{{ transferNoteText(transferDetailMessage) }}</p>
            </div>
          </div>
          <div class="detail-info">
            <div class="row"><span>转账人：</span><b>{{ transferSideLabel(transferDetailMessage) }}</b></div>
            <div class="row"><span>状态：</span><b>{{ transferStatusLabel(transferDetailMessage) }}</b></div>
          </div>
          <div class="sheet-actions" :class="{ 'is-single': !canRespondToTransfer(transferDetailMessage) }">
            <template v-if="canRespondToTransfer(transferDetailMessage)">
              <button type="button" class="btn" @click="respondTransfer('returned')">退回转账</button>
              <button type="button" class="btn primary" @click="respondTransfer('received')">接受转账</button>
            </template>
            <button v-else type="button" class="btn primary" @click="closeTransferDetail">完成</button>
          </div>
        </section>
      </div>
    </transition>
  </teleport>
  </section>
</template>

<style scoped>

.avatar,
.call-avatar {
  position: relative;
  overflow: visible;
}

.avatar > .avatar-frame,
.call-avatar > .avatar-frame {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 3;
  width: 120%;
  height: 120%;
  max-width: none;
  object-fit: contain;
  border-radius: 0;
  transform: translate(-50%, -50%);
  pointer-events: none;
  filter: none;
}

.conv-panel {
  border: 0 !important;
  box-shadow: none !important;
}

.chat-panel {
  position: relative;
}

.chat-load-older{display:block;margin:10px auto 8px;padding:6px 11px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-soft);color:var(--theme-muted);font-size:9px;font-weight:700;cursor:pointer}.chat-scroll {
  position: relative;
  background-color: var(--theme-surface);
}

.chat-head {
  flex: none;
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) 34px 34px;
  align-items: center;
  gap: 4px;
  padding: 12px 14px 18px;
  border-radius: 18px 18px 0 0;
}
.chat-head::after {
  content: none !important;
  display: none !important;
}

.chat-contact-avatar {
  width: 36px;
  height: 36px;
  font-size: 13px;
}

.avatar img,
.call-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: inherit;
  display: block;
}

.chat-head-main {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-width: 0;
  text-align: center;
}

.chat-head-main h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 800;
  letter-spacing: 0.04em;
  color: var(--theme-primary);
}

.chat-head-main span {
  font-size: 11px;
  font-weight: 600;
  color: var(--theme-accent);
}
.chat-head-main .typing-indicator {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  max-width: 100%;
  color: var(--theme-accent);
  font-size: 11px;
  font-style: normal;
  line-height: 1;
  overflow: hidden;
}
.chat-head-main .typing-indicator i {
  flex: none;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
  animation: chat-typing-pulse 1s infinite ease-in-out;
}
.chat-head-main .typing-indicator i:nth-child(2) { animation-delay: .15s; }
.chat-head-main .typing-indicator i:nth-child(3) { animation-delay: .3s; }
.chat-head-main .typing-indicator em {
  min-width: 0;
  margin-left: 3px;
  overflow: hidden;
  font-style: normal;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chat-head-main .cj-chip {
  max-width: 100%;
  min-height: 17px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--theme-muted);
  font: inherit;
  font-size: 10.5px;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
}
@keyframes chat-typing-pulse {
  0%, 70%, 100% { opacity: .35; transform: scale(.8); }
  35% { opacity: 1; transform: scale(1); }
}

.chat-back {
  display: none;
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 0;
  background: rgba(255, 255, 255, 0.7);
  color: var(--theme-primary);
  font-size: 16px;
  line-height: 1;
  place-items: center;
  cursor: pointer;
}

.chat-empty {
  flex: 1;
  min-height: 420px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--theme-accent);
  font-size: 13px;
  font-weight: 600;
}

.chat-empty .seal {
  font-size: 46px;
  filter: drop-shadow(0 6px 12px rgba(var(--theme-accent-rgb), 0.28));
}

/* 输入框只占可用空间，避免右侧文字被按钮区域遮住 */
.chat-input-area {
  align-items: flex-end;
}

.chat-field {
  flex: 1 1 0;
  width: 0;
  min-width: 0;
  min-height: 40px;
  max-height: 104px;
  padding: 10px 14px;
  line-height: 1.45;
  resize: none;
  overflow-y: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.chat-field::-webkit-scrollbar {
  display: none;
  width: 0;
  height: 0;
}

.chat-send-btn {
  flex: none;
  width: 40px;
  min-width: 40px;
  height: 40px;
  padding: 0;
  border: 1px solid var(--theme-primary);
  border-radius: 50%;
  background: var(--theme-primary);
  color: #ffffff;
  display: grid;
  place-items: center;
  place-content: center;
  aspect-ratio: 1;
  font-size: 15px;
  line-height: 1;
  font-weight: 800;
  cursor: pointer;
}

.chat-send-btn:disabled {
  opacity: 0.42;
  cursor: default;
}

@media (max-width: 380px) {
  .chat-input-area {
    gap: 6px;
    padding-right: 10px;
    padding-left: 10px;
  }

  .sticker-btn,
  .chat-more-btn {
    width: 34px;
    height: 34px;
  }

  .plus-btn {
    width: 36px;
    height: 36px;
  }

  .chat-send-btn {
    width: 36px;
    min-width: 36px;
    height: 36px;
    padding: 0;
  }

  .chat-field {
    min-height: 36px;
  }
}

.chat-input-area::before {
  display: none !important;
}

.plus-btn {
  flex: none;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 1px solid var(--theme-border);
  background: var(--theme-pale);
  color: var(--theme-primary);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: transform 0.18s ease, background 0.18s ease;
}
.plus-btn:hover {
  background: #ffffff;
}
.plus-btn.open {
  transform: rotate(45deg);
}
.plus-btn svg {
  width: 19px;
  height: 19px;
  display: block;
}

/* 微信式向下展开的工具面板 */
.tool-panel {
  flex: none;
  max-height: 260px;
  overflow: hidden;
  padding: 14px 14px 16px;
  background: var(--theme-surface);
  border-top: 2px solid var(--theme-border);
}

.tool-grid {
  display: flex;
  flex-wrap: nowrap;
  align-items: flex-start;
  gap: 16px;
  overflow-x: auto;
  overflow-y: hidden;
  padding: 1px 1px 5px;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
  touch-action: pan-x;
}

.tool-grid::-webkit-scrollbar {
  display: none;
}

.tool-page {
  flex: 0 0 100%;
  min-width: 0;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-template-rows: repeat(2, auto);
  align-content: start;
  gap: 10px 8px;
  scroll-snap-align: start;
  scroll-snap-stop: always;
}

.tool-item {
  width: 100%;
  max-width: 82px;
  min-width: 0;
  justify-self: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}

.tool-tile {
  width: 100%;
  aspect-ratio: 1;
  border-radius: 16px;
  border: 1px solid var(--theme-border-soft);
  background: #ffffff;
  box-shadow: 0 4px 12px rgba(var(--theme-accent-rgb), 0.1);
  display: grid;
  place-items: center;
  color: var(--theme-primary);
  transition: transform 0.16s ease, background 0.16s ease;
}
.tool-item:hover .tool-tile {
  background: var(--theme-soft);
  transform: translateY(-2px);
}
.tool-item:active .tool-tile {
  transform: scale(0.94);
}
.tool-tile svg {
  width: 26px;
  height: 26px;
  display: block;
}

.tool-label {
  width: 100%;
  overflow: hidden;
  color: var(--theme-text);
  font-size: 10px;
  font-weight: 600;
  line-height: 1.2;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tool-slide-enter-active,
.tool-slide-leave-active {
  transition: max-height 0.26s ease, opacity 0.2s ease,
    padding-top 0.26s ease, padding-bottom 0.26s ease;
}
.tool-slide-enter-from,
.tool-slide-leave-to {
  max-height: 0;
  opacity: 0;
  padding-top: 0;
  padding-bottom: 0;
}

/* 转账卡片 */
.wish-order-message-card{width:min(250px,calc(100vw - 128px));padding:10px 11px;border:1px solid var(--theme-border-soft);border-radius:12px;background:var(--theme-surface);color:var(--theme-text);display:flex;flex-direction:column;gap:5px;text-align:left;cursor:pointer}
.wish-order-message-head,.wish-order-message-foot{display:flex;align-items:center;justify-content:space-between;gap:8px}.wish-order-message-head b{color:var(--theme-primary);font-size:9px;letter-spacing:.08em}.wish-order-message-head small{padding:2px 5px;border-radius:5px;background:var(--theme-soft);color:var(--theme-muted);font-size:7.5px}.wish-order-message-card>strong{font-size:12px;color:var(--theme-text-strong)}.wish-order-message-items{color:var(--theme-text);font-size:9px;line-height:1.45;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}.wish-order-message-foot{color:var(--theme-muted);font-size:7.5px}.wish-order-message-foot em{color:var(--theme-text-strong);font-size:10px;font-style:normal;font-weight:800}
.transfer-card {
  position: relative;
  align-self: flex-start;
  width: min(240px, calc(100vw - 118px)) !important;
  min-height: 112px;
  padding: 12px 74px 12px 52px !important;
  display: flex;
  flex-direction: column;
  justify-content: center;
  overflow: hidden !important;
}
.transfer-recipient { margin:-2px 0 3px; color:inherit; font-size:10.5px; opacity:.72; }
.transfer-top {
  font-size: 11px;
  font-weight: 700;
  color: var(--theme-text);
}
.transfer-amount {
  margin-top: 4px;
  font-size: 20px;
  font-weight: 800;
  color: var(--theme-primary);
  position: relative;
  z-index: 4;
}
.transfer-note {
  margin-top: 4px;
  max-width: none;
  font-size: 10.5px;
  line-height: 1.5;
  color: var(--theme-text);
  position: relative;
  z-index: 4;
  white-space: normal;
  overflow-wrap: anywhere;
}
.redpacket-card {
  background: var(--theme-danger-surface) !important;
  border-color: var(--theme-danger-border) !important;
}
.redpacket-card .transfer-amount {
  color: var(--theme-accent-warm);
}

/* 图片 / 位置 / 文件 / 礼物卡片 */
.photo-card {
  width: 190px;
  padding: 8px;
}
.photo-card img {
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
  display: block;
  border-radius: 14px;
}
.photo-card .safe-image-fallback {
  width: 100%;
  min-height: 0;
  aspect-ratio: 1;
  border-radius: 14px;
}
.photo-caption {
  margin-top: 6px;
  text-align: center;
  font-size: 10px;
  font-weight: 600;
  color: var(--theme-text);
}

.mini-card {
  width: min(220px, calc(100vw - 128px));
  max-width: 100%;
  padding: 12px 14px;
  overflow: hidden;
}
.mini-kicker {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--theme-muted);
}
.mini-title {
  margin-top: 4px;
  font-size: 13px;
  font-weight: 800;
  color: var(--theme-primary);
}
.mini-sub {
  margin-top: 4px;
  font-size: 10px;
  color: var(--theme-text);
}
.mini-note {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px dashed var(--theme-border-soft);
  color: var(--theme-text);
  font-size: 10.5px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

/* 通话记录 */
.call-row {
  display: flex;
  justify-content: center;
  margin: 14px 0;
}
.call-row .echoes-narrator {
  font-size: 11px;
}

/* 填写层：固定覆盖整个手机视口，内容过高时内部滚动 */
.sheet-backdrop {
  position: fixed;
  inset: 0;
  z-index: 260;
  display: grid;
  place-items: center;
  padding: max(14px, env(safe-area-inset-top)) 14px max(14px, env(safe-area-inset-bottom));
  overflow-y: auto;
  overscroll-behavior: contain;
  background: var(--theme-pale);
  -webkit-backdrop-filter: blur(10px);
  backdrop-filter: blur(10px);
}
.sheet-card {
  width: min(360px, calc(100vw - 28px));
  max-height: calc(100dvh - 28px);
  box-sizing: border-box;
  overflow-y: auto;
  padding: 16px;
}

.hidden-file {
  display: none !important;
}
.sheet-title {
  text-align: center;
  font-size: 15px;
  font-weight: 800;
  color: var(--theme-primary);
  letter-spacing: 0.06em;
}
.amount-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
  padding-bottom: 8px;
  border-bottom: 2px solid var(--theme-border);
}
.amount-row span {
  font-size: 20px;
  font-weight: 800;
  color: var(--theme-primary);
}
.amount-row input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  font-size: 26px;
  font-weight: 800;
  color: #333333;
  outline: none;
}
.quick-amounts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}
.quick-amounts button {
  flex: 1;
  min-width: 58px;
  padding: 7px 4px;
  border-radius: 10px;
  border: 1px solid var(--theme-border);
  background: var(--theme-soft);
  color: var(--theme-primary);
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}
.quick-amounts button:hover {
  background: var(--theme-pale);
}
.sheet-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 12px;
}

.sheet-field > span {
  color: var(--theme-text);
  font-size: 10.5px;
  font-weight: 700;
}

.sheet-note {
  width: 100%;
  margin-top: 0;
  padding: 10px 12px;
  font-size: 12px;
}
.sheet-actions {
  display: flex;
  gap: 10px;
  margin-top: 14px;
}
.sheet-cancel,
.sheet-ok {
  flex: 1;
  padding: 11px;
  border-radius: 12px;
  font-weight: 800;
  font-size: 13px;
  cursor: pointer;
}
.sheet-cancel {
  border: 1px solid var(--theme-border);
  background: #ffffff;
  color: var(--theme-text);
}
.sheet-ok {
  border: 0;
  background: var(--theme-primary);
  color: #ffffff;
  box-shadow: 0 6px 16px rgba(var(--theme-primary-rgb), 0.3);
}

.call-message-bubble {
  min-width: 170px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.nudge-row {
  display: flex;
  justify-content: center;
  margin: 14px 0;
  animation: nudge-shake 0.55s ease;
}

.nudge-row { margin: 22px 0 !important; }
.nudge-row + .msg { margin-top: 42px !important; }
.msg + .nudge-row { margin-top: 38px !important; }
.nudge-row + .call-row,
.call-row + .nudge-row { margin-top: 28px !important; }
.nudge-row span {
  padding: 7px 15px;
  border: 1px dashed var(--theme-border);
  border-radius: 12px;
  background: var(--theme-soft);
  color: var(--theme-accent);
  font-size: 10.5px;
  font-weight: 700;
}
.read-receipt-row { animation: none; margin: 10px 0 16px !important; }
.read-receipt-row span {
  border-style: solid;
  border-color: var(--theme-border-soft);
  border-radius: 12px;
  color: var(--theme-muted);
  font-weight: 600;
}

@keyframes nudge-shake {
  0%, 100% { transform: translateX(0); }
  22% { transform: translateX(-4px); }
  44% { transform: translateX(4px); }
  66% { transform: translateX(-2px); }
  82% { transform: translateX(2px); }
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.18s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

@media (max-width: 980px) {
  .sms-layout.chatting .conv-panel {
    display: none;
  }
  .sms-layout:not(.chatting) .chat-panel {
    display: none;
  }
  .chat-back {
    display: grid;
  }
  .chat-empty {
    min-height: 320px;
  }
}
/* 会话列表与聊天选项 */
.conv-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 2px 7px;
  color: var(--theme-primary);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.12em;
}

.conv-add {
  width: 28px;
  height: 28px;
  border: 1px solid var(--theme-border);
  border-radius: 50%;
  background: var(--theme-soft);
  color: var(--theme-primary);
  font-size: 18px;
  cursor: pointer;
}

.conv-item {
  cursor: pointer;
}

.conv-options {
  flex: none;
  width: 30px;
  height: 30px;
  border: 1px solid var(--theme-border-soft);
  border-radius: 50%;
  background: var(--theme-surface);
  color: var(--theme-accent);
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;
}

.conv-pin {
  margin-right: 5px;
  padding: 1px 4px;
  border-radius: 5px;
  background: var(--theme-pale);
  color: var(--theme-primary);
  font-size: 8px;
  font-weight: 800;
}

.chat-back {
  display: grid !important;
}

.chat-head-options {
  flex: none;
  width: 34px;
  height: 34px;
  margin-left: auto;
  padding: 0;
  border: 1px solid var(--theme-border);
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.75);
  color: var(--theme-primary);
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  font-size: 15px;
  line-height: 1;
  font-weight: 800;
  cursor: pointer;
}

.sticker-btn {
  justify-content: center;
}
.sticker-btn svg {
  width: 20px;
  height: 20px;
  display: block;
}
.sticker-btn,
.chat-more-btn {
  flex: none;
  width: 38px;
  height: 38px;
  border: 1px solid var(--theme-border);
  border-radius: 50%;
  background: var(--theme-soft);
  color: var(--theme-primary);
  display: grid;
  place-items: center;
  font-size: 18px;
  font-weight: 800;
  cursor: pointer;
}

.chat-more-btn {
  padding: 0;
  place-items: center;
  font-size: 12px;
  line-height: 1;
}
.proactive-dots {
  width: 18px;
  height: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  transform: translateY(-1px);
}
.proactive-dots i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: currentColor;
  display: block;
}

.sticker-message img {
  width: 128px;
  height: 128px;
  object-fit: contain;
  display: block;
}
.sticker-message .safe-image-fallback {
  width: 128px;
  height: 128px;
  min-height: 0;
}
.combined-media-message {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 128px));
  gap: 6px;
  align-items: center;
}
.combined-media-message .combined-media-item {
  width: 128px;
  height: 128px;
  object-fit: contain;
  display: block;
  border-radius: 8px;
  background: rgba(255,255,255,.4);
  cursor: zoom-in;
}
.combined-media-message .safe-image-fallback {
  width: 128px;
  height: 128px;
  min-height: 0;
}
@media (max-width: 420px) {
  .combined-media-message { grid-template-columns: repeat(2, minmax(0, 108px)); }
  .combined-media-message .combined-media-item,
  .combined-media-message .safe-image-fallback { width: 108px; height: 108px; }
}
.msg-gift-img.safe-image-fallback {
  width: 84px;
  height: 84px;
  min-height: 0;
  border-radius: 50%;
}

.msg {
  position: relative;
}

.chat-scroll .msg.has-msg-meta {
  margin-bottom: 50px !important;
}

.msg-meta {
  position: absolute;
  left: 52px;
  right: 10px;
  bottom: -38px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  color: var(--theme-muted);
  font-size: 8px;
  line-height: 1.2;
  pointer-events: none;
  box-shadow: none;
  filter: none;
  text-shadow: none;
}

.msg-meta.for-other { left: 52px; }
.msg-source {
  max-width: min(180px, 100%);
  padding: 2px 6px;
  border-radius: 6px;
  background: var(--theme-soft);
  overflow: hidden;
  color: var(--theme-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
  box-shadow: none;
  filter: none;
  text-shadow: none;
}

.msg.media-message {
  margin-top: 32px !important;
  margin-bottom: 18px !important;
}

.msg.transfer-message {
  margin-top: 32px !important;
  margin-bottom: 24px !important;
}

.msg-sender {
  position: absolute;
  top: -13px;
  left: 52px;
  color: var(--theme-muted);
  font-size: 9.5px;
  font-weight: 700;
}

/* 群聊使用更宽松的自适应行距，名称与上一条来源标签不重叠。 */
.chat-scroll.group-chat-scroll .msg {
  margin-top: clamp(20px, 4.8vw, 28px) !important;
  margin-bottom: clamp(20px, 4.8vw, 28px) !important;
  align-items: center;
}
.chat-scroll.group-chat-scroll .msg.other {
  box-sizing: border-box;
  padding-top: clamp(17px, 3.8vw, 21px);
}
.chat-scroll.group-chat-scroll .msg + .msg {
  margin-top: clamp(24px, 5.4vw, 30px) !important;
}
.chat-scroll.group-chat-scroll .nudge-row + .msg {
  margin-top: 42px !important;
}
.chat-scroll.group-chat-scroll .msg.has-msg-meta {
  margin-bottom: clamp(58px, 11vw, 68px) !important;
}
.chat-scroll.group-chat-scroll .msg-sender {
  top: 1px;
  right: 10px;
  max-width: calc(100% - 62px);
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: clamp(9px, 1.3vw, 10.5px);
}

.sms-modal-layer {
  position: fixed;
  inset: 0;
  z-index: 170;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(var(--theme-overlay-rgb), 0.44);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
}

.sms-modal-card {
  width: min(430px, 100%);
  max-height: calc(100dvh - 32px);
  overflow: auto;
  padding: 16px;
  border: 2px solid var(--theme-border);
  border-radius: 20px;
  background: var(--theme-surface);
  box-shadow: 0 24px 60px rgba(var(--theme-overlay-rgb), 0.3);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.sms-modal-card h3 {
  margin: 0 0 4px;
  color: var(--theme-primary);
  font-size: 15px;
  font-weight: 800;
}

.sms-modal-card > input {
  width: 100%;
  padding: 10px;
  border: 1px solid var(--theme-border);
  border-radius: 11px;
  background: #ffffff;
  color: var(--theme-text-strong);
  font-size: 12px;
}

.member-select {
  max-height: 220px;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.member-select label {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--theme-text);
  font-size: 11.5px;
  font-weight: 700;
}

.option-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  color: var(--theme-text-strong);
  font-size: 12px;
  font-weight: 700;
}

.option-row button,
.sms-modal-actions button {
  padding: 8px 13px;
  border: 1px solid var(--theme-border);
  border-radius: 10px;
  background: #ffffff;
  color: var(--theme-primary);
  font-size: 11px;
  font-weight: 800;
  cursor: pointer;
}

.option-row button.active {
  border-color: var(--theme-accent);
  background: var(--theme-pale);
}

.sms-modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.sms-modal-actions.left {
  justify-content: flex-start;
}

.sms-modal-actions button:last-child {
  border: 0;
  background: var(--theme-primary);
  color: #ffffff;
}

.modal-file-button {
  padding: 8px 12px;
  border: 1px solid var(--theme-border);
  border-radius: 10px;
  background: var(--theme-soft);
  color: var(--theme-primary);
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}

.modal-file-button input {
  display: none;
}

.group-bg-preview {
  height: 80px;
  border: 1px solid var(--theme-border);
  border-radius: 12px;
  background-size: cover;
  background-position: center;
}

.group-opacity {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) 38px;
  align-items: center;
  gap: 8px;
  color: var(--theme-text);
  font-size: 10.5px;
  font-weight: 700;
}

.group-opacity input {
  accent-color: var(--theme-primary);
}

.group-opacity strong {
  color: var(--theme-primary);
  text-align: right;
}

/* 只有消息内容区域响应点击，头像、间距和空白区域不触发操作栏 */
.message-content {
  display: contents;
}
.recall-message-stack {
  max-width: min(72%, 520px);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--chat-message-gap, 15px);
}
.msg.me .recall-message-stack {
  align-items: flex-end;
}
.recall-bubble {
  max-width: 100%;
  padding: 7px 12px;
  line-height: 1.6;
  white-space: nowrap;
}
.recall-bubble.expanded {
  white-space: normal;
}
.recall-bubble.clickable {
  cursor: pointer;
}
.recall-label {
  opacity: 0.55;
}
.recall-peek-inline {
  margin-top: 7px;
  padding-top: 7px;
  border-top: 1px solid currentColor;
  color: inherit;
  opacity: 1;
  white-space: pre-wrap;
}
.recall-peek-text,
.recall-peek-line {
  display: block;
  overflow-wrap: anywhere;
}
.recall-peek-image {
  display: block;
  max-width: min(180px, 100%);
  max-height: 180px;
  margin-top: 5px;
  border-radius: 8px;
  object-fit: contain;
}
.card-recall-stack { gap: var(--chat-message-gap, 15px); }
.card-recall-toggle {
  display: block;
  margin: 6px 0 0;
  padding: 1px 7px;
  border: 1px solid currentColor;
  border-radius: 7px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 9px;
  font-weight: 700;
  cursor: pointer;
}
.card-recall-detail {
  max-width: 100%;
  padding: 8px 12px;
  line-height: 1.65;
  cursor: pointer;
}
.card-recall-row { display: block; overflow-wrap: anywhere; }
.msg { cursor: default; }
.msg.selected { background: rgba(var(--theme-border-rgb), 0.18); border-radius: 14px; }
.msg.selecting .bubble,
.msg.selecting .sticker-message,
.msg.selecting .transfer-card,
.msg.selecting .photo-card,
.msg.selecting .mini-card {
  cursor: pointer;
}
.msg-select-mark {
  flex: none;
  align-self: center;
  width: 24px;
  height: 24px;
  border: 1px solid var(--theme-border);
  border-radius: 50%;
  background: #fff;
  color: var(--theme-muted);
  display: grid;
  place-items: center;
  font-size: 14px;
  font-weight: 800;
}
.msg-select-mark.active { background: var(--theme-primary); border-color: var(--theme-primary); color: #fff; }
.forwarded-tag {
  margin-left: auto;
  align-self: flex-start;
  color: var(--theme-muted);
  font-size: 9px;
  font-weight: 700;
}
.quoted-message {
  width: 100%;
  margin: 0 0 6px;
  padding: 6px 8px;
  border: 0;
  border-left: 3px solid var(--theme-accent);
  border-radius: 8px;
  background: var(--theme-pale);
  display: flex;
  flex-direction: column;
  gap: 2px;
  text-align: left;
  cursor: pointer;
  transition: background 0.16s ease;
}
.quoted-message:hover {
  background: rgba(var(--theme-border-rgb), 0.78);
}
.quoted-message strong { color: var(--theme-primary); font-size: 10px; }
.quoted-message span { color: var(--theme-text); font-size: 10.5px; line-height: 1.45; }
.quoted-message .quote-thumb { display: block; width: auto; max-width: 90px; max-height: 44px; border-radius: 5px; object-fit: contain; }
.quote-compose-thumb { display: block; width: auto; max-width: 90px; max-height: 44px; margin-top: 4px; border-radius: 5px; object-fit: contain; }

.quote-jump-target {
  border-radius: 16px;
  animation: quote-jump-flash 1.4s ease;
}

@keyframes quote-jump-flash {
  0%,
  100% {
    background: transparent;
    box-shadow: none;
  }
  22%,
  58% {
    background: var(--theme-pale);
    box-shadow: 0 0 0 4px rgba(var(--theme-muted-rgb), 0.25);
  }
}
.quote-compose {
  flex: none;
  margin: 0 12px 7px;
  padding: 8px 10px;
  border-left: 3px solid var(--theme-accent);
  border-radius: 10px;
  background: var(--theme-soft);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.quote-compose > div { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.quote-compose strong { color: var(--theme-primary); font-size: 10px; }
.quote-compose span { color: var(--theme-text); font-size: 10.5px; line-height: 1.4; }
.quote-compose button { border: 0; background: none; color: var(--theme-muted); font-size: 16px; cursor: pointer; }
.multi-toolbar {
  flex: none;
  padding: 8px 12px;
  border-bottom: 1px solid var(--theme-border-soft);
  background: var(--theme-soft);
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--theme-text-strong);
  font-size: 10.5px;
  font-weight: 700;
}
.multi-toolbar span { flex: 1; }
.multi-toolbar button {
  padding: 6px 9px;
  border: 1px solid var(--theme-border);
  border-radius: 8px;
  background: #fff;
  color: var(--theme-primary);
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
}
.multi-toolbar button:disabled { opacity: .5; cursor: default; }
.chat-action-notice {
  position: absolute;
  top: 64px;
  left: 50%;
  z-index: 15;
  transform: translateX(-50%);
  padding: 5px 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  color: var(--theme-primary);
  font-size: 10px;
  font-weight: 700;
  box-shadow: 0 4px 14px rgba(var(--theme-primary-rgb), 0.16);
}
.action-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.action-grid button {
  padding: 12px 6px;
  border: 1px solid var(--theme-border);
  border-radius: 12px;
  background: #fff;
  color: var(--theme-primary);
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}
.action-grid button.danger { color: var(--theme-accent-warm); border-color: var(--theme-danger-border); background: var(--theme-danger-surface); }
.forward-list { max-height: 320px; overflow: auto; display: flex; flex-direction: column; gap: 6px; }
.forward-list button {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px;
  border: 1px solid var(--theme-border-soft);
  border-radius: 11px;
  background: #fff;
  color: var(--theme-text-strong);
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
}
.forward-avatar {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #fff;
  font-size: 12px;
}
.info-card p { margin: 4px 0 8px; color: var(--theme-text); font-size: 12px; line-height: 1.7; white-space: pre-wrap; }

/* 消息顶部内联建议栏 */
.inline-message-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 12px;
  margin: 8px 8px 4px;
  padding: 8px 10px;
  border-radius: 12px;
  background: var(--theme-soft);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
}
.inline-message-actions > button:not(.inline-result-close) {
  min-width: 38px;
  padding: 3px 2px;
  border: 0;
  background: transparent;
  color: var(--theme-text);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  cursor: pointer;
}
.inline-message-actions > button:not(.inline-result-close):hover {
  color: var(--theme-primary);
}
.inline-message-actions small {
  font-size: 9px;
  font-weight: 700;
  line-height: 1;
}
.inline-forward-title {
  width: 100%;
  color: var(--theme-primary);
  font-size: 10.5px;
  font-weight: 800;
}
.inline-forward-list {
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.inline-forward-list button {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 6px;
  border: 0;
  background: transparent;
  color: var(--theme-text-strong);
  font-size: 10.5px;
  font-weight: 700;
  cursor: pointer;
}
.inline-forward-list .forward-avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #fff;
  font-size: 10px;
}
.inline-result {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.inline-result strong {
  color: var(--theme-primary);
  font-size: 10.5px;
}
.inline-result span {
  color: var(--theme-text);
  font-size: 11px;
  line-height: 1.5;
  white-space: pre-wrap;
}
.inline-result-close {
  align-self: flex-start;
  padding: 3px 5px;
  border: 0;
  background: transparent;
  color: var(--theme-muted);
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
}


.tool-item.active .tool-tile {
  border-color: var(--theme-primary);
  background: var(--theme-pale);
}

.photo-card img {
  cursor: zoom-in;
}

.batch-send-queue {
  flex: none;
  margin: 0 12px 8px;
  padding: 10px;
  border: 1px solid var(--theme-border);
  border-radius: 14px;
  background: var(--theme-surface);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.batch-queue-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.batch-queue-head > div {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.batch-queue-head strong {
  color: var(--theme-primary);
  font-size: 12px;
  font-weight: 800;
}

.batch-queue-head span {
  color: var(--theme-muted);
  font-size: 9.5px;
}

.batch-queue-head > button {
  flex: none;
  width: 24px;
  height: 24px;
  border: 1px solid var(--theme-border);
  border-radius: 50%;
  background: #ffffff;
  color: var(--theme-primary);
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
}

.batch-queue-list {
  max-height: 128px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.batch-queue-item {
  min-width: 0;
  padding: 6px 7px;
  border-radius: 9px;
  background: #ffffff;
  display: flex;
  align-items: center;
  gap: 7px;
}

.batch-queue-index {
  flex: none;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--theme-pale);
  color: var(--theme-primary);
  font-size: 9px;
  font-weight: 800;
}

.batch-queue-item img {
  flex: none;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  object-fit: cover;
}

.batch-queue-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--theme-text);
  font-size: 10.5px;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.batch-queue-item > button {
  flex: none;
  width: 20px;
  height: 20px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--theme-muted);
  cursor: pointer;
}

.batch-queue-empty {
  padding: 9px 10px;
  border-radius: 9px;
  background: #ffffff;
  color: var(--theme-muted);
  font-size: 10px;
  line-height: 1.5;
}

.batch-queue-actions {
  display: flex;
  justify-content: flex-end;
  gap: 7px;
}

.batch-queue-actions button {
  padding: 7px 12px;
  border: 1px solid var(--theme-border);
  border-radius: 9px;
  background: #ffffff;
  color: var(--theme-text);
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
}

.batch-queue-actions button.primary {
  border-color: var(--theme-primary);
  background: var(--theme-primary);
  color: #ffffff;
}

.batch-queue-actions button:disabled {
  opacity: 0.45;
  cursor: default;
}

.photo-preview-layer {
  position: fixed;
  inset: 0;
  z-index: 320;
  display: grid;
  place-items: center;
  padding: 34px 18px;
  background: rgba(var(--theme-overlay-rgb), 0.88);
  cursor: zoom-out;
}

.photo-preview-layer img {
  display: block;
  max-width: min(94vw, 1100px);
  max-height: 88dvh;
  border-radius: 8px;
  object-fit: contain;
  box-shadow: 0 18px 60px rgba(0, 0, 0, 0.42);
}
.photo-preview-layer .safe-image-fallback {
  min-width: min(320px, 82vw);
  min-height: 180px;
  border-radius: 12px;
}

.photo-preview-close {
  position: fixed;
  top: max(14px, env(safe-area-inset-top));
  right: 16px;
  width: 38px;
  height: 38px;
  border: 1px solid rgba(255, 255, 255, 0.6);
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.35);
  color: #ffffff;
  font-size: 22px;
  line-height: 1;
  cursor: pointer;
}

.nudge-layer {
  position: fixed;
  inset: 0;
  z-index: 310;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(var(--theme-overlay-rgb), 0.42);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
}

.nudge-card {
  width: min(360px, 100%);
  max-height: calc(100dvh - 32px);
  overflow-y: auto;
  padding: 16px;
  border: 1px solid var(--theme-border);
  border-radius: 18px;
  background: #ffffff;
  box-shadow: 0 24px 60px rgba(var(--theme-overlay-rgb), 0.28);
  display: flex;
  flex-direction: column;
  gap: 13px;
}

.nudge-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 11px;
  border-bottom: 1px solid var(--theme-border-soft);
}

.nudge-head > div {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.nudge-head strong {
  color: var(--theme-primary);
  font-size: 14px;
  font-weight: 800;
}

.nudge-head span {
  color: var(--theme-muted);
  font-size: 9.5px;
}

.nudge-head > button {
  flex: none;
  width: 28px;
  height: 28px;
  border: 1px solid var(--theme-border);
  border-radius: 50%;
  background: var(--theme-surface);
  color: var(--theme-primary);
  font-size: 17px;
  line-height: 1;
  cursor: pointer;
}

.nudge-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.nudge-label {
  color: var(--theme-text);
  font-size: 10px;
  font-weight: 800;
}

.nudge-options {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}

.nudge-options button {
  min-width: 48px;
  padding: 7px 11px;
  border: 1px solid var(--theme-border);
  border-radius: 999px;
  background: var(--theme-surface);
  color: var(--theme-text);
  font-size: 10.5px;
  font-weight: 700;
  cursor: pointer;
}

.nudge-options button.active {
  border-color: var(--theme-primary);
  background: var(--theme-primary);
  color: #ffffff;
}

.nudge-text-options {
  flex-direction: column;
  align-items: stretch;
}

.nudge-text-options button {
  width: 100%;
  min-width: 0;
  padding: 10px 12px;
  border-radius: 12px;
  text-align: left;
  white-space: normal;
  overflow-wrap: anywhere;
}

.nudge-symbol-options button {
  min-width: 38px;
  height: 34px;
  padding: 0 9px;
  font-size: 16px;
}

.nudge-custom-text input,
.nudge-custom-symbol input {
  width: 100%;
  min-width: 0;
  padding: 9px 10px;
  border: 1px solid var(--theme-border);
  border-radius: 10px;
  background: var(--theme-soft);
  color: var(--theme-text-strong);
  font-size: 11px;
}

.nudge-custom-text,
.nudge-custom-symbol {
  display: flex;
  gap: 7px;
}

.nudge-custom-text button,
.nudge-custom-symbol button {
  flex: none;
  padding: 0 12px;
  border: 1px solid var(--theme-border);
  border-radius: 10px;
  background: #ffffff;
  color: var(--theme-primary);
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
}

.nudge-preview {
  min-height: 48px;
  padding: 12px;
  border: 1px dashed var(--theme-border);
  border-radius: 12px;
  display: grid;
  place-items: center;
  background: var(--theme-soft);
  color: var(--theme-primary);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.55;
  text-align: center;
  word-break: break-word;
}

.nudge-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.nudge-actions button {
  padding: 8px 15px;
  border: 1px solid var(--theme-border);
  border-radius: 10px;
  background: #ffffff;
  color: var(--theme-text);
  font-size: 10.5px;
  font-weight: 700;
  cursor: pointer;
}

.nudge-actions button.primary {
  border-color: var(--theme-primary);
  background: var(--theme-primary);
  color: #ffffff;
}

.nudge-actions button:disabled {
  opacity: 0.45;
  cursor: default;
}

.decorated-card {
  position: relative;
  display: block;
  width: fit-content;
  max-width: 100%;
}

.decorated-card::before,
.decorated-card::after {
  content: none;
  display: none;
  position: absolute;
  pointer-events: none;
  z-index: 5;
  background: none !important;
  border: 0;
  box-shadow: none !important;
  filter: none !important;
  text-shadow: none !important;
}

.decorated-card.from-other::before {
  top: -28px;
  left: -20px;
  width: clamp(52px, 15vw, 66px);
  height: clamp(52px, 15vw, 66px);
  background: url("../assets/theme/bubble-other.png") no-repeat center/contain;
  transform: rotate(-5deg);
  filter: drop-shadow(0 3px 5px rgba(var(--theme-accent-rgb), 0.1));
}

.decorated-card.from-me::before {
  top: -22px;
  right: -16px;
  width: clamp(42px, 12vw, 52px);
  height: clamp(42px, 12vw, 52px);
  background: url("../assets/theme/bubble-user.png") no-repeat center/contain;
  transform: rotate(4deg);
  filter: drop-shadow(0 3px 5px rgba(var(--theme-accent-rgb), 0.1));
}
/* 聊天礼物卡：和转账卡一样跟随消息左右对齐，头像正常显示 */
.gift-old-wrap{width:min(100%,260px);max-width:min(72%,260px)}
.msg-gift{width:100%;display:block}
.msg-gift-card{width:100%;padding:22px 18px 14px;box-sizing:border-box;border:1px solid rgba(0,0,0,.07);border-radius:20px;background:#fff;box-shadow:0 6px 20px rgba(0,0,0,.06);text-align:center}
.msg-gift-emoji{width:84px;height:84px;margin:0 auto;border-radius:50%;display:grid;place-items:center;overflow:hidden;font-size:42px;line-height:1}
.msg-gift-img{width:100%;height:100%;object-fit:cover;border-radius:50%}
.msg-gift-name{margin-top:14px;color:#111;font-size:16px;font-weight:600;letter-spacing:2px}
.msg-gift-divider{width:46px;height:1px;margin:12px auto 0;background:#e5e5e5}
.msg-gift-wish{margin-top:12px;color:#8a8a8a;font-size:13px;line-height:1.75;word-break:break-word}
.msg-gift-foot{display:flex;align-items:flex-end;justify-content:space-between;margin-top:14px}.mg-side-group{display:flex;flex-direction:column;align-items:flex-start;gap:3px}.mg-side{color:#b5b5b5;font-size:11px;letter-spacing:.5px}.mg-time{color:#b5b5b5;font-size:10px;line-height:1;font-variant-numeric:tabular-nums}.msg-gift-price{color:#c8c8c8;font-size:11px;letter-spacing:.3px}
/* 聊天工具与互动卡 */
.chat-tool-workbench{flex:none;display:flex;flex-direction:column;max-height:min(64vh,560px);margin:0 12px 10px;padding:11px;border:1px solid var(--theme-border-soft);border-radius:14px;background:var(--theme-surface);box-shadow:0 8px 22px rgba(var(--theme-overlay-rgb),.08);overflow:hidden}
.chat-tool-head{flex:none;display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:9px}.chat-tool-head>div{display:flex;flex-direction:column;gap:2px}.chat-tool-head strong{color:var(--theme-primary);font-size:12px}.chat-tool-head span{color:var(--theme-muted);font-size:8.5px}.chat-tool-head button{width:24px;height:24px;border:0;border-radius:50%;background:var(--theme-soft);color:var(--theme-muted);font-size:15px;cursor:pointer}
.chat-tool-body{display:flex;flex-direction:column;gap:8px}.chat-tool-body label{display:flex;flex-direction:column;gap:4px;color:var(--theme-text);font-size:9px}.chat-tool-body textarea,.chat-tool-body input{width:100%;padding:8px;border:1px solid var(--theme-border-soft);border-radius:9px;background:var(--theme-soft);color:var(--theme-text);font:inherit;font-size:10px;resize:vertical}.chat-tool-grid{display:grid;grid-template-columns:1fr 1fr;gap:7px}.search-grid{grid-template-columns:1fr 1fr}.search-grid label:first-child{grid-column:1/-1}.tool-primary{padding:8px 10px;border:0;border-radius:9px;background:var(--theme-primary);color:var(--theme-inverse);font-size:10px;font-weight:800;cursor:pointer}.tool-primary:disabled{opacity:.45}.decision-result{display:flex;align-items:center;flex-wrap:wrap;gap:7px;padding:8px;border-radius:9px;background:var(--theme-soft);color:var(--theme-text);font-size:9px}.decision-result strong{color:var(--theme-primary);font-size:12px}.decision-result button{margin-left:auto;padding:4px 7px;border:1px solid var(--theme-border-soft);border-radius:7px;background:var(--theme-surface);color:var(--theme-primary);font-size:8px;cursor:pointer}.tool-history summary{color:var(--theme-muted);font-size:8.5px;cursor:pointer}.tool-history p{display:flex;justify-content:space-between;gap:8px;margin:5px 0;color:var(--theme-muted);font-size:8px}.tool-history p b{color:var(--theme-text);font-weight:600}.search-result-list{max-height:190px;overflow:auto;display:flex;flex-direction:column;gap:5px}.search-result-list button{display:grid;grid-template-columns:45px 1fr auto;align-items:center;gap:6px;padding:6px 7px;border:1px solid var(--theme-border-soft);border-radius:8px;background:var(--theme-soft);text-align:left;cursor:pointer}.search-result-list button span{color:var(--theme-primary);font-size:8px}.search-result-list button strong{overflow:hidden;color:var(--theme-text);font-size:9px;text-overflow:ellipsis;white-space:nowrap}.search-result-list button small{color:var(--theme-muted);font-size:7px}.tool-empty{min-height:60px;display:grid;place-items:center;color:var(--theme-muted);font-size:9px}
/* 聊天工具 */
@media(max-width:560px){.chat-tool-workbench{margin:0 7px 8px;padding:9px}.chat-tool-grid{grid-template-columns:1fr}.search-grid{grid-template-columns:1fr}.search-grid label:first-child{grid-column:auto}.search-result-list button{grid-template-columns:38px 1fr}.search-result-list button small{display:none}}

.chat-scroll:not(.group-chat-scroll) .msg{margin:6px 0!important}
.chat-scroll:not(.group-chat-scroll) .msg + .msg{margin-top:4px!important}
.chat-scroll:not(.group-chat-scroll) .msg.media-message{margin-top:10px!important;margin-bottom:8px!important}
.chat-scroll:not(.group-chat-scroll) .msg.transfer-message{margin-top:10px!important;margin-bottom:10px!important}
.chat-scroll:not(.group-chat-scroll) .msg.has-msg-meta{margin-bottom:42px!important}
.chat-scroll .echoes-timestamp{margin:12px 0 5px!important}
.group-avatar-editor{display:flex;align-items:center;gap:10px;margin:8px 0}.group-avatar-preview{width:54px;height:54px;flex:none;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:var(--theme-soft);color:var(--theme-primary);font-size:18px}.group-avatar-preview img{width:100%;height:100%;object-fit:cover}.nudge-group-target{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:10px 0;color:var(--theme-text);font-size:10px}.nudge-group-target select{padding:7px 9px;border:1px solid var(--theme-border-soft);border-radius:8px;background:var(--theme-soft);color:var(--theme-text);font:inherit;font-size:10px}.decision-group-members{display:flex;flex-wrap:wrap;gap:6px}.decision-group-members>span{width:100%;color:var(--theme-muted);font-size:8.5px}.decision-group-members label{display:flex;align-items:center;gap:4px;padding:5px 7px;border-radius:7px;background:var(--theme-soft);font-size:9px}.decision-group-members input{accent-color:var(--theme-primary)}
.group-call-banner{width:calc(100% - 24px);margin:0 12px 8px;padding:8px 10px;display:flex;align-items:center;gap:9px;border:1px solid var(--theme-border-soft);border-radius:12px;background:var(--theme-soft);color:var(--theme-text);text-align:left;cursor:pointer}
.group-call-banner-copy{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}.group-call-banner-copy strong{font-size:11px}.group-call-banner-copy small{overflow:hidden;color:var(--theme-muted);font-size:9px;text-overflow:ellipsis;white-space:nowrap}.group-call-banner>b{flex:none;color:var(--theme-primary);font-size:9px}
.group-call-live{width:8px;height:8px;flex:none;border-radius:50%;background:var(--theme-positive,#43b581);box-shadow:0 0 0 3px color-mix(in srgb,var(--theme-positive,#43b581) 18%,transparent);animation:group-call-pulse 1.5s ease-in-out infinite}
@keyframes group-call-pulse{50%{opacity:.45;transform:scale(.8)}}
.group-call-hint{margin:-2px 0 9px;color:var(--theme-muted);font-size:9px;line-height:1.5}.group-call-member-select{max-height:min(42dvh,300px);overflow:auto}
.group-call-manager{width:min(360px,calc(100vw - 30px));max-height:min(76dvh,560px);overflow:auto}.group-call-manager-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:11px}.group-call-manager-head h3{margin:0}.group-call-manager-head p{margin:3px 0 0;color:var(--theme-muted);font-size:9px}.group-call-manager-head>strong{padding:4px 7px;border-radius:999px;background:var(--theme-soft);color:var(--theme-primary);font-size:9px}
.group-call-member-list{display:flex;flex-direction:column;gap:6px;margin:8px 0 13px}.group-call-member-row{display:flex;align-items:center;gap:8px;padding:6px;border-radius:10px;background:var(--theme-soft);font-size:10px}.group-call-member-row>span:nth-child(2){flex:1;min-width:0}.group-call-member-row>b{color:var(--theme-muted);font-size:8.5px}.group-call-member-row>b.online{color:var(--theme-positive,#43b581)}.group-call-member-avatar{width:30px;height:30px;flex:none;border-radius:50%;overflow:hidden;display:grid;place-items:center;color:#fff;font-size:10px}.group-call-member-avatar img{width:100%;height:100%;object-fit:cover}
.group-call-manager-actions{display:grid;grid-template-columns:1fr 1fr;gap:7px}.group-call-manager-actions button{min-height:38px;border:0;border-radius:10px;font:inherit;font-size:10px;font-weight:800;cursor:pointer}.group-call-manager-actions .join{background:var(--theme-primary);color:var(--theme-inverse)}.group-call-manager-actions .leave{background:var(--theme-soft);color:var(--theme-text)}.group-call-manager-actions .end{grid-column:1/-1;background:var(--theme-danger-surface,var(--theme-soft));color:var(--theme-accent-warm)}
@media(max-width:560px){.group-call-banner{width:calc(100% - 18px);margin:0 9px 7px}.group-call-manager{width:calc(100vw - 24px)}}

/* 每条消息作为一个完整条目排版：时间、气泡/图片、标签共同决定内容高度，条目之间保持统一空隙。 */
.chat-scroll{--chat-message-gap:15px;display:flex!important;flex-direction:column!important;gap:var(--chat-message-gap)!important;padding-bottom:32px!important;}
.chat-message-item{flex:none;width:100%;display:flex;flex-direction:column;gap:var(--chat-message-gap)!important;margin:0!important;padding:0!important;overflow:visible;}
.chat-message-item .echoes-timestamp{margin:0!important;line-height:1.35;}
.chat-message-item .msg,.chat-message-item .msg.media-message,.chat-message-item .msg.transfer-message,.chat-message-item .msg.gift-message,.chat-message-item .msg.has-msg-meta{margin:0!important;padding:0!important;align-items:center!important;flex-wrap:wrap!important;row-gap:0!important;overflow:visible!important;}
.chat-scroll:not(.group-chat-scroll) .chat-message-item .msg,.chat-scroll:not(.group-chat-scroll) .chat-message-item .msg.media-message,.chat-scroll:not(.group-chat-scroll) .chat-message-item .msg.transfer-message,.chat-scroll:not(.group-chat-scroll) .chat-message-item .msg.gift-message,.chat-scroll:not(.group-chat-scroll) .chat-message-item .msg.has-msg-meta,.chat-scroll.group-chat-scroll .chat-message-item .msg,.chat-scroll.group-chat-scroll .chat-message-item .msg.media-message,.chat-scroll.group-chat-scroll .chat-message-item .msg.transfer-message,.chat-scroll.group-chat-scroll .chat-message-item .msg.gift-message,.chat-scroll.group-chat-scroll .chat-message-item .msg.has-msg-meta{margin:0!important;}
.chat-message-item .msg + .msg{margin-top:0!important;}
.chat-message-item .echoes-bubble-user,.chat-message-item .echoes-bubble-other{transform:none!important;}
.chat-message-item .msg-meta{position:static!important;left:auto!important;right:auto!important;bottom:auto!important;order:99;flex:0 0 calc(100% - 52px)!important;width:calc(100% - 52px)!important;margin:6px 8px 0 52px!important;padding:0;}
.message-bubble-wrap{max-width:min(72%,520px);display:flex;flex-direction:column;align-items:flex-start;}
.ask-message-wrap{width:100%;max-width:min(72%,348px)}
.msg.me .message-bubble-wrap{align-items:flex-end;}
.message-bubble-wrap>.bubble{max-width:100%;}
.message-bubble-wrap .msg-meta-inline{position:static!important;left:auto!important;right:auto!important;bottom:auto!important;order:initial!important;flex:none!important;width:auto!important;margin:6px 0 0!important;display:flex;flex-wrap:wrap;gap:4px;}
.chat-avatar-column{flex:none;display:flex;flex-direction:column;align-items:center;gap:7px;align-self:flex-start;}
.chat-avatar-time{color:var(--theme-muted);font-size:11px;line-height:1;white-space:nowrap;font-variant-numeric:tabular-nums;}
.chat-message-item .msg .bubble{min-height:42px;box-sizing:border-box;}
.chat-message-item .msg-sender{top:0;right:auto;left:52px;}
.chat-message-item .msg.other:has(.msg-sender){padding-top:14px!important;}
.chat-message-item .nudge-row,.chat-message-item .call-row,.chat-message-item .read-receipt-row{margin:0!important;}
.nudge-pager{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;}
.nudge-pager button{padding:6px 10px;border:1px solid var(--theme-border);border-radius:9px;background:var(--theme-surface);color:var(--theme-text);font-size:9px;font-weight:700;cursor:pointer;}
.nudge-pager span{color:var(--theme-muted);font-size:9px;}
.group-member-manager{margin:10px 0 12px;padding:10px;border-radius:12px;background:var(--theme-soft)}
.group-member-manager-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:7px;color:var(--theme-text)}.group-member-manager-head strong{font-size:10.5px}.group-member-manager-head span{color:var(--theme-muted);font-size:9px}
.group-member-choices{max-height:180px;overflow:auto}.group-member-choices label{position:relative}.group-member-choices small{margin-left:auto;color:var(--theme-muted);font-size:7.5px}
.group-member-hint{margin:7px 0 0;color:var(--theme-muted);font-size:8.5px;line-height:1.55}
.group-settings-danger{margin-top:12px;padding-top:10px;border-top:1px solid var(--theme-border-soft)}.group-settings-danger button{width:100%;padding:9px;border:0;border-radius:10px;background:var(--theme-danger-surface,var(--theme-soft));color:var(--theme-accent-warm);font:inherit;font-size:9.5px;font-weight:800;cursor:pointer}
@media(max-width:560px){.group-member-choices{max-height:150px}}

/* Pure header icons: no circular shell */
.chat-head {
  position: relative;
  display: flex;
  align-items: center;
  gap: 4px;
}
.chat-head .chat-back { margin-right: auto; }
.chat-head-main {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: max-content;
  max-width: calc(100% - 132px);
  z-index: 1;
  pointer-events: none;
}
.chat-head-main .cj-chip { pointer-events: auto; }
.chat-head-main h2 { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chat-head .chat-back,
.chat-head .chat-head-options,
.chat-head .clean-header-icon {
  width: 34px;
  height: 34px;
  margin-left: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  color: var(--theme-primary);
}
.chat-head .chat-head-options svg { width: 20px; height: 20px; display: block; }
.chat-head .chat-back:hover, .chat-head .chat-head-options:hover { background: transparent; color: var(--theme-primary); }
.clean-modal-layer { background: rgba(var(--theme-overlay-rgb), .36); }
.call-kind-card { width: min(360px, 100%); padding: 15px; border: 1px solid var(--theme-border-soft); border-radius: 16px; background: var(--theme-surface); color: var(--theme-text); box-shadow: 0 18px 42px rgba(var(--theme-overlay-rgb), .22); }
.call-kind-card header { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.call-kind-card header strong { font-size: 13px; color: var(--theme-text-strong); }
.call-kind-card header button { width: 28px; height: 28px; padding: 0; border: 0; border-radius: 0; background: transparent; color: var(--theme-muted); font-size: 18px; cursor: pointer; }
.call-kind-card p { margin: 7px 0 13px; color: var(--theme-muted); font-size: 9.5px; }
.call-kind-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
.call-kind-actions button { min-height: 88px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 7px; border: 1px solid var(--theme-border-soft); border-radius: 12px; background: var(--theme-soft); color: var(--theme-text); font: inherit; cursor: pointer; }
.call-kind-actions button span { font-size: 25px; color: var(--theme-primary); line-height: 1; }
.call-kind-actions button b { font-size: 10px; }

.chat-tool-head button,
.nudge-head > button {
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}



/* 一起听邀请与推歌卡片：沿用当前气泡皮肤 */
.listen-invite-bubble,
.song-push-bubble {
  width: min(276px, 100%);
  box-sizing: border-box;
  padding: 11px 12px;
}
.listen-invite-head {
  display: flex;
  align-items: center;
  gap: 9px;
}
.listen-invite-icon {
  flex: none;
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border: 1px solid currentColor;
  border-radius: 50%;
  font-size: 15px;
  opacity: .9;
}
.listen-invite-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.listen-invite-copy strong {
  font-size: 11px;
  line-height: 1.35;
}
.listen-invite-copy small {
  overflow: hidden;
  font-size: 8.5px;
  line-height: 1.35;
  opacity: .7;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.listen-invite-status {
  margin: 8px 0 0;
  font-size: 9px;
  line-height: 1.45;
  opacity: .78;
}
.listen-invite-actions {
  display: flex;
  gap: 6px;
  margin-top: 9px;
}
.listen-invite-actions button {
  min-height: 28px;
  padding: 0 10px;
  border: 1px solid currentColor;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 8.5px;
  font-weight: 700;
  cursor: pointer;
  opacity: .72;
}
.listen-invite-actions button.primary {
  opacity: 1;
  font-weight: 850;
}
.song-push-card {
  width: 100%;
  min-width: 0;
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr) 24px;
  align-items: center;
  gap: 9px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  font: inherit;
  cursor: pointer;
}
.song-push-cover {
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  overflow: hidden;
  border-radius: 9px;
  background: rgba(127, 127, 127, .14);
  font-size: 18px;
}
.song-push-cover :deep(img) {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}
.song-push-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.song-push-copy small {
  font-size: 8px;
  opacity: .66;
}
.song-push-copy strong {
  overflow: hidden;
  font-size: 10.5px;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.song-push-copy em {
  overflow: hidden;
  font-style: normal;
  font-size: 8.5px;
  opacity: .7;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.song-push-play {
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border: 1px solid currentColor;
  border-radius: 50%;
  font-size: 8px;
  opacity: .85;
}


/* 功能类消息卡片 */
.listen-invite-bubble{cursor:pointer}
.call-function-wrap{max-width:min(78%,320px);display:flex;flex-direction:column}
.msg.me .call-function-wrap{align-items:flex-end}
.call-function-card{width:100%;min-height:50px;display:flex;align-items:center;gap:10px;padding:9px 12px;border:1px solid var(--theme-border-soft);border-radius:13px;background:var(--theme-surface);color:var(--theme-text);text-align:left;font:inherit;cursor:pointer;box-shadow:0 8px 20px -18px rgba(var(--theme-overlay-rgb),.45)}
.call-function-icon{flex:none;width:32px;height:32px;display:grid;place-items:center;border-radius:10px;background:var(--theme-soft);color:var(--theme-primary);font-size:16px;font-weight:700}
.call-function-copy{min-width:0;display:flex;flex-direction:column;gap:2px}
.call-function-copy strong{overflow:hidden;color:var(--theme-text-strong);font-size:10px;line-height:1.35;text-overflow:ellipsis;white-space:nowrap}
.call-function-copy small{color:var(--theme-muted);font-size:8px;line-height:1.35}

/* ===== 转账卡：与普通字卡一致左右对齐，金额下虚线 + 灰色小字留言 ===== */
.transfer-message-wrap {
  width: min(100%, 300px);
  max-width: min(72%, 300px);
}
.transfer-bubble {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  width: 100%;
  min-width: 176px;
  max-width: 100%;
  box-sizing: border-box;
  padding: 12px 14px 11px;
  overflow: hidden;
  border: 1px solid var(--theme-border);
  border-radius: 20px;
  background: var(--theme-surface);
  color: var(--theme-text);
  box-shadow: 0 4px 14px rgba(var(--theme-overlay-rgb), 0.08);
  text-align: left;
  font: inherit;
  cursor: pointer;
}
.transfer-bubble.transfer-skin-follow {
  background: #ffffff;
  border-color: #dedede;
  color: #171717;
}
.msg.me .transfer-bubble.transfer-skin-follow {
  background: #171717;
  border-color: #171717;
  color: #ffffff;
}
.transfer-bubble:not(.transfer-skin-follow) {
  color: #333333;
}
.transfer-bubble-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
}
.transfer-bubble-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.04em;
}
.transfer-bubble-label svg {
  width: 15px;
  height: 15px;
}
.transfer-bubble-status {
  flex: none;
  padding: 3px 8px;
  border-radius: 999px;
  background: rgba(127, 127, 127, 0.12);
  font-size: 9px;
  font-weight: 600;
  line-height: 1.2;
}
.transfer-bubble.opened .transfer-bubble-status {
  background: rgba(74, 144, 226, 0.14);
  color: var(--theme-primary);
}
.transfer-bubble,
.transfer-bubble.opened,
.transfer-bubble.expired {
  opacity: 1 !important;
  filter: none !important;
}
.transfer-bubble-amount {
  margin-top: 6px;
  font-size: 23px;
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: 0.01em;
  font-variant-numeric: tabular-nums;
}
.transfer-bubble-divider {
  display: block;
  width: 100%;
  height: 0;
  margin: 9px 0 7px;
  border-top: 1px dashed currentColor;
  opacity: 0.28;
}
.transfer-bubble-note {
  display: block;
  width: 100%;
  color: inherit;
  opacity: 0.58;
  font-size: 10.5px;
  line-height: 1.55;
  word-break: break-word;
}
.transfer-bubble-side {
  display: block;
  margin-top: 7px;
  color: inherit;
  opacity: 0.48;
  font-size: 9px;
  line-height: 1.35;
}

/* ===== 通话信息卡共用转账卡皮肤 ===== */
.call-function-card {
  position: relative;
  overflow: hidden;
  color: #333333;
}
.call-function-card.transfer-skin-follow {
  color: var(--theme-text);
}
.call-function-card:not(.transfer-skin-follow) {
  color: #333333;
}
.call-function-card:not(.transfer-skin-follow) .call-function-icon {
  background: rgba(255, 255, 255, 0.58);
  color: #555555;
}
.call-function-card:not(.transfer-skin-follow) .call-function-copy strong {
  color: inherit;
}
.call-function-card:not(.transfer-skin-follow) .call-function-copy small {
  color: inherit;
  opacity: 0.58;
}

/* ===== 新版礼物卡：照搬礼物卡代码参考的列表态 ===== */
.gift-list-wrap {
  width: min(100%, 340px);
  max-width: min(82%, 340px);
}
.gift-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-rows: auto auto;
  gap: 8px 11px;
  width: 100%;
  box-sizing: border-box;
  padding: 11px 12px 10px;
  border: 1px solid rgba(35, 31, 27, 0.055);
  border-radius: 18px;
  background: #ffffff;
  box-shadow: 0 16px 34px -28px rgba(40, 34, 28, 0.6);
  color: #231f1b;
  text-align: left;
  font: inherit;
  cursor: pointer;
  appearance: none;
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
}
.gift-row:hover {
  transform: translateY(-1px);
  border-color: rgba(35, 31, 27, 0.1);
  box-shadow: 0 20px 38px -28px rgba(40, 34, 28, 0.62);
}
.gift-row:active { transform: translateY(0) scale(0.995); }
.gift-row:focus-visible {
  outline: none;
  border-color: rgba(35, 31, 27, 0.28);
  box-shadow: 0 0 0 3px rgba(35, 31, 27, 0.08), 0 16px 34px -28px rgba(40, 34, 28, 0.6);
}
.gift-thumb {
  grid-row: 1;
  grid-column: 1;
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  overflow: hidden;
  border-radius: 12px;
  background: #f6efe2;
  flex: none;
  font-size: 23px;
  line-height: 1;
}
.gift-thumb :deep(img) {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.gift-thumb :deep(.safe-image-fallback) {
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  font-size: 0;
}
.gift-main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  grid-row: 1;
  grid-column: 2;
  min-width: 0;
  padding-top: 2px;
}
.gift-title {
  margin: 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  color: #231f1b;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
  letter-spacing: 0.01em;
}
.gift-sub {
  margin: 0;
  overflow: hidden;
  color: #9c958b;
  font-size: 10.5px;
  letter-spacing: 0.03em;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.gift-foot {
  grid-row: 2;
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
  padding-top: 2px;
}
.gift-note {
  overflow: hidden;
  min-width: 0;
  color: #9c958b;
  font-size: 10.5px;
  letter-spacing: 0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.gift-note.is-empty { opacity: 0.55; }
.gift-status {
  flex: none;
  padding: 4px 10px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: #f7f5f1;
  color: #6f6961;
  font-size: 10px;
  letter-spacing: 0.06em;
  line-height: 1.2;
  white-space: nowrap;
}
.gift-status[data-status="accepted"] {
  background: #171512;
  border-color: #171512;
  color: #ffffff;
}
.gift-status[data-status="rejected"] {
  background: transparent;
  border-color: #dfd8ce;
  color: #9c958b;
}

/* ===== 新版礼物卡：照搬礼物卡代码参考的底部详情弹层 ===== */
.gift-sheet-layer {
  position: fixed;
  inset: 0;
  z-index: 140;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(26, 22, 18, 0.32);
  -webkit-backdrop-filter: blur(2px);
  backdrop-filter: blur(2px);
}
.gift-sheet {
  width: min(430px, 100%);
  max-height: 88vh;
  overflow-y: auto;
  overscroll-behavior: contain;
  box-sizing: border-box;
  padding: 8px 18px calc(18px + env(safe-area-inset-bottom));
  border-radius: 24px 24px 0 0;
  background: #ffffff;
  color: #231f1b;
  box-shadow: 0 -22px 60px -34px rgba(30, 26, 22, 0.55);
}
.sheet-grab {
  width: 36px;
  height: 4px;
  margin: 2px auto 10px;
  border-radius: 999px;
  background: #e7e2da;
}
.sheet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 2px 0 14px;
}
.sheet-head h2 {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 0.01em;
}
.sheet-close {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: #f7f5f1;
  color: #6d675f;
  font-size: 17px;
  line-height: 1;
  cursor: pointer;
  transition: background 0.16s ease, transform 0.16s ease;
}
.sheet-close:hover { background: #efece6; }
.sheet-close:active { transform: scale(0.94); }
.detail-card {
  display: flex;
  gap: 12px;
  padding: 10px;
  border: 1px solid #f0ece5;
  border-radius: 16px;
  background: #ffffff;
  box-shadow: 0 12px 26px -24px rgba(40, 34, 28, 0.55);
}
.detail-thumb {
  flex: none;
  display: grid;
  place-items: center;
  width: 68px;
  height: 68px;
  overflow: hidden;
  border-radius: 12px;
  background: #f6efe2;
  font-size: 32px;
  line-height: 1;
}
.detail-thumb :deep(img) {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.detail-thumb :deep(.safe-image-fallback) {
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  font-size: 0;
}
.detail-main { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.detail-name {
  margin: 0;
  overflow: hidden;
  color: #231f1b;
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: 0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.detail-price {
  margin: 0;
  color: #c8452f;
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  font-variant-numeric: tabular-nums;
}
.detail-label { margin: 3px 0 0; color: #9c958b; font-size: 10.5px; letter-spacing: 0.04em; }
.detail-desc {
  margin: 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  color: #6f6961;
  font-size: 11px;
  line-height: 1.6;
}
.detail-info {
  margin-top: 12px;
  padding: 12px 14px;
  border-radius: 14px;
  background: #f7f5f1;
  display: grid;
  gap: 7px;
  color: #9c958b;
  font-size: 11.5px;
  letter-spacing: 0.02em;
}
.detail-info b {
  min-width: 0;
  overflow: hidden;
  color: #231f1b;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.detail-info .row { display: flex; gap: 6px; min-width: 0; }
.detail-info .row span { flex: none; }
.detail-note-label {
  margin: 16px 2px 7px;
  color: #9c958b;
  font-size: 10.5px;
  letter-spacing: 0.06em;
}
.detail-note {
  padding: 11px 12px;
  border: 1px solid #efeae2;
  border-radius: 12px;
  background: #ffffff;
  color: #231f1b;
  font-size: 11.5px;
  line-height: 1.65;
  word-break: break-word;
}
.detail-note.is-empty { color: #9c958b; }
.sheet-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-top: 20px;
}
.sheet-actions.is-single { grid-template-columns: 1fr; }
.sheet-actions .btn {
  height: 44px;
  padding: 0 14px;
  border: 1px solid #dfd8ce;
  border-radius: 12px;
  background: #ffffff;
  color: #231f1b;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 0.02em;
  cursor: pointer;
  transition: transform 0.16s ease, background 0.16s ease, border-color 0.16s ease;
}
.sheet-actions .btn:hover { background: #faf8f4; }
.sheet-actions .btn:active { transform: scale(0.985); }
.sheet-actions .btn.primary {
  border-color: #171512;
  background: #171512;
  color: #ffffff;
}
.sheet-actions .btn.primary:hover { background: #000000; }
.gift-sheet-enter-active, .gift-sheet-leave-active { transition: opacity 0.22s ease; }
.gift-sheet-enter-active .gift-sheet, .gift-sheet-leave-active .gift-sheet {
  transition: transform 0.3s cubic-bezier(0.32, 0.72, 0.24, 1);
}
.gift-sheet-enter-from, .gift-sheet-leave-to { opacity: 0; }
.gift-sheet-enter-from .gift-sheet, .gift-sheet-leave-to .gift-sheet { transform: translateY(102%); }
@media (max-width: 360px) {
  .gift-thumb { width: 42px; height: 42px; }
  .detail-thumb { width: 60px; height: 60px; }
}

.transfer-detail-card .transfer-detail-icon {
  color: #171512;
  background: #f7f5f1;
}
.transfer-detail-card .transfer-detail-icon :deep(svg) {
  width: 34px;
  height: 34px;
}
.transfer-detail-card .transfer-detail-amount {
  color: #171512;
}
</style>



