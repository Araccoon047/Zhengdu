<script setup>
import { computed, ref, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { CONTACT_AUTO_DEFAULTS, settings, saveSettingsNow } from '../settings'
import { contactDisplayName, removeContact, saveChatDataNow, sendIncomingText, updateContact } from '../chat'
import { cropImage } from '../image-crop'
import { backgroundLayerStyle } from '../background-style'
import { avatarFrameStyle } from '../avatar-frame-style'
import { worldSenseSummary } from '../world-sense-engine'
import {
  getContactAvatarLib,
  addToContactAvatarLib,
  removeFromContactAvatarLib,
  applyContactAvatar,
  setAvatarLibTargetContact,
} from '../avatar-lib'
import { requestChatTool, go } from '../store'
import ProbabilityField from './ProbabilityField.vue'
import LineGlyph from './LineGlyph.vue'
import ThemeAppearancePanel from './ThemeAppearancePanel.vue'

const props = defineProps({ open: Boolean, contact: { type: Object, default: null } })
const emit = defineEmits(['close', 'deleted'])

const TABS = [
  { id: 'profile', label: '形象' }, { id: 'reply', label: '回话' }, { id: 'proactive', label: '主动' },
  { id: 'look', label: '外观' }, { id: 'sound', label: '声音' }, { id: 'call', label: '通话' },
  { id: 'log', label: '记录' }, { id: 'my', label: '我的' },
]
const CALL_TABS = [
  { id: 'base', label: '共用' },
  { id: 'voice', label: '语音通话' },
  { id: 'video', label: '视频通话' },
  { id: 'look', label: '通话美化' },
]

const activeTab = ref('profile')
const callSubTab = ref('base')
const draft = ref(null)
const autoDraft = ref({ ...CONTACT_AUTO_DEFAULTS })
const notice = ref('')
const avatarLibrary = ref([])
const isFullscreen = ref(false)
let noticeTimer = 0
let hydrating = false
let draftSaveTimer = 0
let autoSaveTimer = 0
let draftDirty = false
let autoDirty = false

const profileSnapshot = computed(() => {
  if (!draft.value) return ''
  const { messages, cards, cardGroups, ...profile } = draft.value
  return JSON.stringify(profile)
})

const title = computed(() => draft.value ? contactDisplayName(draft.value) : '联系人设置')
const displayName = computed(() => draft.value?.note || draft.value?.name || 'TA')
const messageCount = computed(() => Array.isArray(draft.value?.messages) ? draft.value.messages.length : 0)
function previewBackgroundStyle(url, opacity) {
  const layer = backgroundLayerStyle(url, opacity)
  if (!layer) return null
  return {
    '--preview-bg-image': layer.backgroundImage || 'none',
    '--preview-bg-opacity': layer.opacity ?? 1,
  }
}
const backgroundStyle = computed(() => previewBackgroundStyle(draft.value?.chatBackground, draft.value?.chatBackgroundOpacity))
const momentsCoverStyle = computed(() => previewBackgroundStyle(draft.value?.momentsCover, draft.value?.momentsCoverOpacity ?? 100))

function refreshAvatarLibrary() {
  avatarLibrary.value = getContactAvatarLib(draft.value?.id || props.contact?.id || '')
}
const proactiveMinValue = computed({
  get: () => Number(autoDraft.value.proactiveMinMinutes ?? settings.minInterval) || 5,
  set: (value) => { autoDraft.value.proactiveMinMinutes = Math.max(1, Math.min(720, Math.round(Number(value) || 5))) },
})
const proactiveMaxValue = computed({
  get: () => Number(autoDraft.value.proactiveMaxMinutes ?? settings.maxInterval) || 60,
  set: (value) => { autoDraft.value.proactiveMaxMinutes = Math.max(1, Math.min(720, Math.round(Number(value) || 60))) },
})

watch(() => [props.open, props.contact?.id], async () => {
  if (!props.open || !props.contact) return
  hydrating = true
  activeTab.value = 'profile'
  callSubTab.value = 'base'
  notice.value = ''
  draft.value = { ...props.contact }
  const id = props.contact.id
  refreshAvatarLibrary()
  if (!settings.contactAutoSettings[id]) settings.contactAutoSettings[id] = { ...CONTACT_AUTO_DEFAULTS }
  autoDraft.value = { ...CONTACT_AUTO_DEFAULTS, ...settings.contactAutoSettings[id] }
  draftDirty = false
  autoDirty = false
  await nextTick()
  hydrating = false
}, { immediate: true })

watch(profileSnapshot, (value, previous) => {
  if (previous === undefined) return
  scheduleDraftSave()
})

watch(autoDraft, () => scheduleAutoSave(), { deep: true })

function showNotice(text) {
  notice.value = text
  window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => { if (notice.value === text) notice.value = '' }, 2200)
}

function syncFullscreen() {
  isFullscreen.value = Boolean(document.fullscreenElement)
}

function handleAvatarStorage(event) {
  if (!event || !event.key || String(event.key).startsWith('zhengdu_avatar_')) refreshAvatarLibrary()
}

onMounted(() => {
  document.addEventListener('fullscreenchange', syncFullscreen)
  window.addEventListener('storage', handleAvatarStorage)
})
onUnmounted(() => {
  clearTimeout(draftSaveTimer)
  clearTimeout(autoSaveTimer)
  if (props.open) flushAutoSave()
  window.clearTimeout(noticeTimer)
  document.removeEventListener('fullscreenchange', syncFullscreen)
  window.removeEventListener('storage', handleAvatarStorage)
})

function persistDraft() {
  if (!props.contact || !draft.value) return
  const { messages, cards, cardGroups, ...profile } = draft.value
  updateContact(props.contact.id, profile)
  saveChatDataNow()
  draftDirty = false
}

function persistAuto() {
  if (!props.contact) return
  settings.contactAutoSettings[props.contact.id] = { ...autoDraft.value }
  saveSettingsNow()
  autoDirty = false
}

function scheduleDraftSave() {
  if (hydrating || !props.open || !props.contact || !draft.value) return
  draftDirty = true
  clearTimeout(draftSaveTimer)
  draftSaveTimer = window.setTimeout(() => {
    draftSaveTimer = 0
    persistDraft()
  }, 280)
}

function scheduleAutoSave() {
  if (hydrating || !props.open || !props.contact) return
  autoDirty = true
  clearTimeout(autoSaveTimer)
  autoSaveTimer = window.setTimeout(() => {
    autoSaveTimer = 0
    persistAuto()
  }, 220)
}

function flushAutoSave() {
  if (draftSaveTimer) {
    clearTimeout(draftSaveTimer)
    draftSaveTimer = 0
    persistDraft()
  } else if (draftDirty) {
    persistDraft()
  }
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer)
    autoSaveTimer = 0
    persistAuto()
  } else if (autoDirty) {
    persistAuto()
  }
  saveSettingsNow()
}
function close() {
  flushAutoSave()
  emit('close')
}

async function pickImage(event, key, options) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file || !draft.value) return
  const result = await cropImage(file, options)
  if (result) draft.value[key] = result
}

async function pickAvatarImage(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file || !draft.value) return
  const result = await cropImage(file, {
    title: '裁剪联系人头像',
    aspectRatio: 1,
    lockAspect: true,
    shape: 'circle',
    maxSide: 512,
    quality: .88,
  })
  if (!result || !draft.value) return
  draft.value.avatarImage = result
  addToContactAvatarLib(draft.value.id, result)
  applyContactAvatar(draft.value.id, result)
  refreshAvatarLibrary()
  showNotice('头像已上传并存入头像库')
}

async function pickAvatarLibraryFile(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file || !draft.value) return
  const result = await cropImage(file, {
    title: '裁剪头像库图片',
    aspectRatio: 1,
    lockAspect: true,
    shape: 'circle',
    maxSide: 512,
    quality: .88,
  })
  if (!result || !draft.value) return
  addToContactAvatarLib(draft.value.id, result)
  draft.value.avatarImage = result
  applyContactAvatar(draft.value.id, result)
  refreshAvatarLibrary()
  showNotice('已上传到头像库并设为当前头像')
}

function useLibraryAvatar(src) {
  if (!draft.value || !src) return
  draft.value.avatarImage = src
  applyContactAvatar(draft.value.id, src)
  showNotice('已从头像库更换头像')
}

function clearCurrentAvatar() {
  if (!draft.value) return
  draft.value.avatarImage = ''
  applyContactAvatar(draft.value.id, '')
}

function deleteLibraryAvatar(index) {
  if (!draft.value) return
  if (removeFromContactAvatarLib(draft.value.id, index)) {
    refreshAvatarLibrary()
    showNotice('已从头像库移除')
  }
}

function saveCurrentAvatarToLibrary() {
  if (!draft.value?.avatarImage) return
  addToContactAvatarLib(draft.value.id, draft.value.avatarImage)
  refreshAvatarLibrary()
  showNotice('当前头像已存入头像库')
}

function openAvatarLibrary() {
  if (!draft.value) return
  setAvatarLibTargetContact(draft.value.id)
  close()
  go('avatarLib')
}

async function pickAutoImage(event, key, options) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  const result = await cropImage(file, options)
  if (result) autoDraft.value[key] = result
}

function sendPerceptionCard() {
  if (!props.contact) return
  const summary = worldSenseSummary(props.contact.id)
  sendIncomingText(summary || '想你了，来看看你。', props.contact.id)
  showNotice('感知卡已发送')
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

function exportChatJson() {
  if (!props.contact) return
  downloadFile(
    `争渡聊天-${displayName.value}-${Date.now()}.json`,
    JSON.stringify({
      contact: { name: props.contact.name, note: props.contact.note, messages: draft.value?.messages || [], cards: props.contact.cards || [] },
      exportedAt: new Date().toISOString(),
    }, null, 2),
    'application/json;charset=utf-8'
  )
  showNotice('聊天记录已导出 JSON')
}

function exportChatTxt() {
  if (!props.contact) return
  const lines = (draft.value?.messages || []).map((message) => {
    const who = message.from === 'me' ? (settings.userName || '我') : message.from === 'system' ? '系统' : contactDisplayName(props.contact)
    const time = message.time || (message.createdAt ? new Date(message.createdAt).toLocaleString('zh-CN') : '')
    const text = message.text || (message.type === 'photo' ? '[图片]' : message.type === 'sticker' ? '[表情包]' : '')
    return `[${time}] ${who}: ${text}`
  })
  downloadFile(`争渡聊天-${displayName.value}-${Date.now()}.txt`, lines.join('\n'), 'text/plain;charset=utf-8')
  showNotice('聊天记录已导出 TXT')
}

async function importChat(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file || !props.contact) return
  try {
    const parsed = JSON.parse(await file.text())
    const raw = Array.isArray(parsed) ? parsed : (parsed.messages || parsed.contact?.messages || [])
    if (!Array.isArray(raw)) throw new Error('invalid chat export')
    const imported = raw
      .filter((message) => message && typeof message === 'object')
      .map((message, index) => ({
        ...message,
        id: String(message.id || `import-${Date.now()}-${index}`),
        from: ['me', 'other', 'system'].includes(message.from) ? message.from : 'other',
        type: message.type || 'text',
        text: String(message.text ?? ''),
        time: String(message.time || ''),
        createdAt: Number(message.createdAt) || Date.now(),
      }))
    updateContact(props.contact.id, { messages: imported })
    if (draft.value) draft.value.messages = imported
    saveChatDataNow()
    showNotice(`已导入 ${imported.length} 条聊天记录`)
  } catch {
    showNotice('导入失败：文件不是有效的聊天记录 JSON')
  }
}

function clearChat() {
  if (!props.contact || !window.confirm(`确定清空与「${displayName.value}」的全部聊天记录吗？`)) return
  updateContact(props.contact.id, { messages: [] })
  if (draft.value) draft.value.messages = []
  saveChatDataNow()
  showNotice('聊天记录已清空，联系人保留')
}

function deleteContact() {
  if (!props.contact || !window.confirm(`确定删除联系人「${displayName.value}」吗？`)) return
  removeContact(props.contact.id)
  emit('deleted', props.contact.id)
  emit('close')
}

function openChatSearch() {
  emit('close')
  requestChatTool('search')
  go('sms')
}

function openLayout() {
  emit('close')
  go('home')
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
    syncFullscreen()
  } catch {
    showNotice('当前环境不支持全屏切换')
  }
}
</script>

<template>
  <teleport to="body">
    <div v-if="open && draft" class="contact-settings-layer" @click.self="close">
      <section class="contact-settings-page">
        <header class="contact-settings-head">
          <button type="button" class="head-icon clean" aria-label="关闭联系人设置" @click="close"><LineGlyph type="back" /></button>
          <div><span>联系人设置</span><strong>{{ title }}</strong></div>
          <span class="autosave-caption">自动保存</span>
        </header>
        <nav class="contact-settings-tabs" role="tablist" aria-label="联系人设置分类">
          <button v-for="tab in TABS" :key="tab.id" type="button" :class="{ on: activeTab === tab.id }" @click="activeTab = tab.id">{{ tab.label }}</button>
        </nav>
        <div v-if="notice" class="contact-settings-notice">{{ notice }}</div>
        <main class="contact-settings-body">
          <template v-if="activeTab === 'profile'">
            <section class="cs-card">
              <div class="profile-preview">
                <span class="profile-avatar" :style="{ background: draft.color }"><img v-if="draft.avatarImage" :src="draft.avatarImage" alt="" /><template v-else>{{ draft.avatar || 'T' }}</template><img v-if="draft.avatarFrame" class="profile-frame" :src="draft.avatarFrame" :style="avatarFrameStyle(draft)" alt="" /></span>
                <div><strong>{{ displayName }}</strong><small>{{ draft.name || 'TA' }}</small></div>
              </div>
              <label class="cs-field"><span>名字</span><input v-model="draft.name" type="text" maxlength="30" /></label>
              <label class="cs-field"><span>聊天显示名 / 备注</span><input v-model="draft.note" type="text" maxlength="20" /></label>
              <div class="cs-avatar-current-row">
                <div><strong>当前头像</strong><small>上传的新头像会自动存入头像库</small></div>
                <div class="cs-inline-actions">
                  <label class="cs-upload">上传头像<input type="file" accept="image/*" @change="pickAvatarImage" /></label>
                  <button v-if="draft.avatarImage" type="button" @click="clearCurrentAvatar">清除头像</button>
                </div>
              </div>
            </section>

            <section class="cs-card cs-avatar-library-card">
              <div class="cs-card-head">
                <div>
                  <h3>头像库</h3>
                  <p class="cs-note">和头像库 APP 自动联立，点选图片即可更换当前联系人的头像。</p>
                </div>
                <button type="button" class="cs-open-library" @click="openAvatarLibrary">打开头像库</button>
              </div>
              <div v-if="avatarLibrary.length" class="cs-avatar-grid">
                <div v-for="(src, index) in avatarLibrary" :key="src" class="cs-avatar-item" :class="{ current: draft.avatarImage === src }">
                  <button type="button" class="cs-avatar-pick" :aria-label="draft.avatarImage === src ? '当前使用中的头像' : '使用这个头像'" @click="useLibraryAvatar(src)">
                    <img :src="src" alt="" />
                  </button>
                  <span v-if="draft.avatarImage === src" class="cs-avatar-current">在用</span>
                  <button type="button" class="cs-avatar-remove" aria-label="从头像库移除" @click="deleteLibraryAvatar(index)">×</button>
                </div>
              </div>
              <div v-else class="cs-avatar-empty">还没有头像，先上传一张；上传后头像库 APP 里也会出现。</div>
              <div class="cs-inline-actions cs-avatar-library-actions">
                <label class="cs-upload">上传到头像库<input type="file" accept="image/*" @change="pickAvatarLibraryFile" /></label>
                <button v-if="draft.avatarImage && !avatarLibrary.includes(draft.avatarImage)" type="button" @click="saveCurrentAvatarToLibrary">把当前头像存入头像库</button>
              </div>
            </section>
          </template>

          <template v-else-if="activeTab === 'reply'">
            <section class="cs-card"><h3>回复节奏</h3><label class="cs-field"><span>回复速度</span><select v-model="draft.replyFrequency"><option value="fast">快</option><option value="normal">正常</option><option value="slow">慢</option></select></label><div class="cs-grid"><label><span>最短回复（秒）</span><input v-model.number="autoDraft.replyDelayMinSeconds" type="number" min="0" max="3600" /></label><label><span>最长回复（秒）</span><input v-model.number="autoDraft.replyDelayMaxSeconds" type="number" min="0" max="3600" /></label><label><span>最少条数</span><input v-model.number="autoDraft.replyMessageMin" type="number" min="1" max="10" /></label><label><span>最多条数</span><input v-model.number="autoDraft.replyMessageMax" type="number" min="1" max="10" /></label></div></section>
            <section class="cs-card"><h3>字卡与概率</h3><div class="cs-grid probabilities"><ProbabilityField v-model="autoDraft.customCardChance" v-model:random-value="autoDraft.customCardChanceRandom" label="自定义字卡（%）" /><ProbabilityField v-model="autoDraft.systemCardChance" v-model:random-value="autoDraft.systemCardChanceRandom" label="系统字卡（%）" /><ProbabilityField v-model="autoDraft.touchChance" v-model:random-value="autoDraft.touchChanceRandom" label="拍一拍（%）" /><ProbabilityField v-model="autoDraft.stickerChance" v-model:random-value="autoDraft.stickerChanceRandom" label="表情包（%）" /><ProbabilityField v-model="autoDraft.photoChance" v-model:random-value="autoDraft.photoChanceRandom" label="图片（%）" /><ProbabilityField v-model="autoDraft.emojiChance" v-model:random-value="autoDraft.emojiChanceRandom" label="Emoji（%）" /><ProbabilityField v-model="autoDraft.quoteChance" v-model:random-value="autoDraft.quoteChanceRandom" label="引用（%）" /><ProbabilityField v-model="autoDraft.recallChance" v-model:random-value="autoDraft.recallChanceRandom" label="撤回（%）" /></div><label class="cs-check"><span>允许多字卡拼句</span><input v-model="autoDraft.multiCardEnabled" type="checkbox" /></label><div class="cs-grid"><label><span>最少字卡</span><input v-model.number="autoDraft.multiCardMin" type="number" min="1" max="10" /></label><label><span>最多字卡</span><input v-model.number="autoDraft.multiCardMax" type="number" min="1" max="10" /></label></div></section>
            <section class="cs-card"><h3>词典拼字</h3><label class="cs-check"><span>聊天使用词典拼字</span><input v-model="autoDraft.dictionaryEnabled" type="checkbox" /></label><div class="cs-grid"><label><span>最少词数</span><input v-model.number="autoDraft.dictionaryMin" type="number" min="1" max="20" /></label><label><span>最多词数</span><input v-model.number="autoDraft.dictionaryMax" type="number" min="1" max="20" /></label></div><div class="cs-grid probabilities"><ProbabilityField v-model="autoDraft.dictionaryChance" v-model:random-value="autoDraft.dictionaryChanceRandom" label="使用词典概率（%）" /></div></section>
          </template>

          <template v-else-if="activeTab === 'proactive'">
            <section class="cs-card">
              <h3>免打扰</h3>
              <label class="cs-check"><span>开启后这一位不再主动给你发消息</span><input v-model="autoDraft.proactiveDnd" type="checkbox" /></label>
              <p class="cs-note">到点那一句不生成，也没有未读、横幅、提示音和离线补发。</p>
            </section>
            <section class="cs-card">
              <h3>主动找你</h3>
              <label class="cs-check"><span>开启主动发送</span><input v-model="autoDraft.proactiveEnabled" type="checkbox" /></label>
              <div class="cs-grid probabilities"><ProbabilityField v-model="autoDraft.proactiveMessageChance" v-model:random-value="autoDraft.proactiveMessageChanceRandom" label="主动概率（%）" /></div>
              <div class="cs-grid">
                <label><span>最少间隔（分钟，覆盖总设置）</span><input v-model.number="proactiveMinValue" type="number" min="1" max="720" /></label>
                <label><span>最多间隔（分钟，覆盖总设置）</span><input v-model.number="proactiveMaxValue" type="number" min="1" max="720" /></label>
                <label><span>最少条数</span><input v-model.number="autoDraft.proactiveMessageMin" type="number" min="1" max="10" /></label>
                <label><span>最多条数</span><input v-model.number="autoDraft.proactiveMessageMax" type="number" min="1" max="10" /></label>
              </div>
              <label class="cs-check"><span>拉长主动找我的间隔（最长 3 小时一次）</span><input v-model="autoDraft.proactiveLongInterval" type="checkbox" /></label>
              <label class="cs-check"><span>主动消息显示「主动」小签</span><input v-model="autoDraft.proactiveBadge" type="checkbox" /></label>
              <label class="cs-check"><span>按 TA 此刻在做什么浮动间隔</span><input v-model="autoDraft.proactiveByState" type="checkbox" /></label>
              <div class="cs-grid"><label><span>其中说给群（%）</span><input v-model.number="autoDraft.proactiveGroupChance" type="number" min="0" max="100" /></label></div>
            </section>
            <section class="cs-card">
              <h3>感知卡</h3>
              <div class="cs-grid"><label><span>每次机会的发卡概率（%）</span><input v-model.number="autoDraft.proactiveSenseChance" type="number" min="0" max="100" /></label></div>
              <div class="cs-inline-actions"><button type="button" @click="sendPerceptionCard">现在发一张看看</button></div>
            </section>
            <section class="cs-card">
              <h3>回忆闪回</h3>
              <div class="cs-grid"><label><span>每次主动开口提旧话的机会（%）</span><input v-model.number="autoDraft.proactiveFlashbackChance" type="number" min="0" max="100" /></label></div>
              <p class="cs-note">主动发消息时有机会把你说过的一句话捡回来。</p>
            </section>
            <section class="cs-card">
              <h3>强制拆开未读的信</h3>
              <label class="cs-check"><span>TA 会把没拆的信直接摊在你面前</span><input v-model="autoDraft.forceOpenLetterOn" type="checkbox" /></label>
              <div v-if="autoDraft.forceOpenLetterOn" class="cs-grid"><label><span>每次进聊天页的触发概率（%）</span><input v-model.number="autoDraft.forceOpenLetterChance" type="number" min="0" max="100" /></label></div>
            </section>
            <section class="cs-card">
              <h3>收藏</h3>
              <div class="cs-grid">
                <label><span>聊天消息（%）</span><input v-model.number="autoDraft.proactiveFavoriteChatChance" type="number" min="0" max="100" /></label>
                <label><span>我寄的信（%）</span><input v-model.number="autoDraft.proactiveFavoriteMailChance" type="number" min="0" max="100" /></label>
                <label><span>我发的朋友圈（%）</span><input v-model.number="autoDraft.proactiveFavoriteFeedChance" type="number" min="0" max="100" /></label>
                <label><span>把收藏发回聊天（%）</span><input v-model.number="autoDraft.proactiveFavoriteSendChance" type="number" min="0" max="100" /></label>
              </div>
            </section>
            <section class="cs-card">
              <h3>其它主动动作</h3>
              <div class="cs-grid probabilities"><ProbabilityField v-model="autoDraft.proactiveGiftChance" v-model:random-value="autoDraft.proactiveGiftChanceRandom" label="礼物（%）" /><ProbabilityField v-model="autoDraft.proactiveTransferChance" v-model:random-value="autoDraft.proactiveTransferChanceRandom" label="转账（%）" /><ProbabilityField v-model="autoDraft.proactiveNudgeChance" v-model:random-value="autoDraft.proactiveNudgeChanceRandom" label="拍一拍（%）" /><ProbabilityField v-model="autoDraft.proactiveCallChance" v-model:random-value="autoDraft.proactiveCallChanceRandom" label="电话（%）" /></div>
            </section>
            <section class="cs-card">
              <h3>朋友圈与来信</h3>
              <div class="cs-grid probabilities"><ProbabilityField v-model="autoDraft.momentsLikeChance" v-model:random-value="autoDraft.momentsLikeChanceRandom" label="朋友圈点赞（%）" /><ProbabilityField v-model="autoDraft.momentsCommentChance" v-model:random-value="autoDraft.momentsCommentChanceRandom" label="朋友圈评论（%）" /><ProbabilityField v-model="autoDraft.momentsReplyChance" v-model:random-value="autoDraft.momentsReplyChanceRandom" label="回复评论（%）" /><ProbabilityField v-model="autoDraft.letterWriteChance" v-model:random-value="autoDraft.letterWriteChanceRandom" label="主动写信（%）" /><ProbabilityField v-model="autoDraft.letterReplyChance" v-model:random-value="autoDraft.letterReplyChanceRandom" label="回信（%）" /></div>
              <div class="cs-grid probabilities"><ProbabilityField v-model="autoDraft.momentsPinChance" v-model:random-value="autoDraft.momentsPinChanceRandom" label="联系人朋友圈置顶概率（%）" /></div>
              <p class="cs-note">联系人发布新的朋友圈时，按这个概率置顶联系人自己的这条动态。</p>
              <div class="cs-grid">
                <label><span>信件表情包概率（%）</span><input v-model.number="autoDraft.letterStickerChance" type="number" min="0" max="100" /></label>
                <label><span>信件图片概率（%）</span><input v-model.number="autoDraft.letterPhotoChance" type="number" min="0" max="100" /></label>
              </div>
              <label class="cs-check"><span>信件使用词典拼字</span><input v-model="autoDraft.letterDictionaryEnabled" type="checkbox" /></label>
            </section>
          </template>

          <template v-else-if="activeTab === 'look'">
            <ThemeAppearancePanel :contact="draft" />
            <section class="cs-card">
              <h3>聊天背景与朋友圈封面</h3>
              <div class="cs-bg-grid">
                <div class="cs-bg-editor">
                  <div class="cs-background-preview" :style="backgroundStyle || {}"><span v-if="!draft.chatBackground">聊天背景预览</span></div>
                  <div class="cs-inline-actions">
                    <label class="cs-upload">上传聊天背景<input type="file" accept="image/*" @change="pickImage($event, 'chatBackground', { title: '裁剪聊天背景', aspectRatio: 9 / 16, lockAspect: true, shape: 'rect', maxSide: 1600, quality: .84 })" /></label>
                    <button v-if="draft.chatBackground" type="button" @click="draft.chatBackground = ''">清除背景</button>
                  </div>
                  <label class="cs-field range"><span>背景不透明度</span><input v-model.number="draft.chatBackgroundOpacity" type="range" min="0" max="100" /><b>{{ draft.chatBackgroundOpacity }}%</b></label>
                </div>
                <div class="cs-bg-editor">
                  <div class="cs-moments-preview" :style="momentsCoverStyle || {}"><span v-if="!draft.momentsCover">朋友圈背景预览</span></div>
                  <div class="cs-inline-actions">
                    <label class="cs-upload">上传朋友圈封面<input type="file" accept="image/*" @change="pickImage($event, 'momentsCover', { title: '裁剪朋友圈封面', aspectRatio: 16 / 9, lockAspect: true, shape: 'rect', maxSide: 1600, quality: .84 })" /></label>
                    <button v-if="draft.momentsCover" type="button" @click="draft.momentsCover = ''">清除封面</button>
                  </div>
                  <label class="cs-field range"><span>朋友圈背景不透明度</span><input v-model.number="draft.momentsCoverOpacity" type="range" min="0" max="100" /><b>{{ draft.momentsCoverOpacity ?? 100 }}%</b></label>
                </div>
              </div>
              <p class="cs-note">聊天背景和朋友圈封面只作用于当前联系人；两个预览和滑杆会一直保留。</p>
            </section>
          </template>

          <template v-else-if="activeTab === 'sound'">
            <section class="cs-card"><h3>声音</h3><label class="cs-field"><span>通知音</span><select v-model="draft.notificationSound"><option value="default">默认</option><option value="soft">轻柔</option><option value="clear">清脆</option><option value="none">静音</option></select></label><p class="cs-note">当前争渡版本没有联系人独立 TTS 音色，这里保留通知音设置。</p></section>
          </template>

          <template v-else-if="activeTab === 'call'">
            <nav class="cs-subtabs" aria-label="通话设置分类">
              <button v-for="tab in CALL_TABS" :key="tab.id" type="button" :class="{ on: callSubTab === tab.id }" @click="callSubTab = tab.id">{{ tab.label }}</button>
            </nav>
            <template v-if="callSubTab === 'base'">
              <section class="cs-card">
                <h3>共用</h3>
                <label class="cs-check"><span>单独设置这一位的通话</span><input v-model="autoDraft.callIndependent" type="checkbox" /></label>
                <div class="cs-subhead">接通与时长</div>
                <div class="cs-grid">
                  <label><span>接通（%）</span><input v-model.number="autoDraft.callAnswerChance" type="number" min="0" max="100" /></label>
                  <label><span>拒绝（%）</span><input v-model.number="autoDraft.rejectChance" type="number" min="0" max="100" /></label>
                  <label><span>未接（%）</span><input v-model.number="autoDraft.noAnswerChance" type="number" min="0" max="100" /></label>
                  <label><span>忙线（%）</span><input v-model.number="autoDraft.callBusyChance" type="number" min="0" max="100" /></label>
                  <label><span>响铃最快（秒）</span><input v-model.number="autoDraft.callRingMinSeconds" type="number" min="1" max="60" /></label>
                  <label><span>响铃最慢（秒）</span><input v-model.number="autoDraft.callRingMaxSeconds" type="number" min="1" max="60" /></label>
                  <label><span>通话最短（分钟）</span><input v-model.number="autoDraft.callMinMinutes" type="number" min="1" max="60" /></label>
                  <label><span>通话最长（分钟）</span><input v-model.number="autoDraft.callMaxMinutes" type="number" min="1" max="1440" /></label>
                </div>
                <label class="cs-check"><span>允许联系人拒接</span><input v-model="autoDraft.allowReject" type="checkbox" /></label>
                <label class="cs-check"><span>无人接听自动结束</span><input v-model="autoDraft.noAnswerEnd" type="checkbox" /></label>
                <div class="cs-grid"><label><span>无人接听等待（秒）</span><input v-model.number="autoDraft.noAnswerSeconds" type="number" min="1" max="300" /></label></div>
              </section>
              <section class="cs-card">
                <h3>结束方式与来电</h3>
                <label class="cs-check"><span>禁止联系人主动挂断</span><input v-model="autoDraft.forbidContactHangup" type="checkbox" /></label>
                <div class="cs-grid"><label><span>主动挂断概率（%）</span><input v-model.number="autoDraft.contactHangupChance" type="number" min="0" max="100" /></label></div>
                <label class="cs-check"><span>允许这位联系人给我打电话</span><input v-model="autoDraft.callsAllowed" type="checkbox" /></label>
                <label class="cs-check"><span>允许这位 TA 主动来电</span><input v-model="autoDraft.callIncomingEnabled" type="checkbox" /></label>
                <div class="cs-grid">
                  <label><span>主动打来的几率（%）</span><input v-model.number="autoDraft.proactiveCallChance" type="number" min="0" max="100" /></label>
                  <label><span>来电响铃（秒）</span><input v-model.number="autoDraft.incomingRingSeconds" type="number" min="1" max="120" /></label>
                  <label><span>来电间隔最快（分钟）</span><input v-model.number="autoDraft.callIncomingMinMinutes" type="number" min="1" max="1440" /></label>
                  <label><span>来电间隔最慢（分钟）</span><input v-model.number="autoDraft.callIncomingMaxMinutes" type="number" min="1" max="1440" /></label>
                  <label><span>来电是视频通话的几率（%）</span><input v-model.number="autoDraft.callIncomingVideoChance" type="number" min="0" max="100" /></label>
                </div>
                <label class="cs-check"><span>刷新页面不打断通话</span><input v-model="autoDraft.callResumeOnReload" type="checkbox" /></label>
              </section>
            </template>
            <template v-else-if="callSubTab === 'voice'">
              <section class="cs-card">
                <h3>接通语音</h3>
                <label class="cs-check"><span>接通时播 TA 的语音</span><input v-model="autoDraft.voiceGreetingEnabled" type="checkbox" /></label>
                <div class="cs-grid">
                  <label><span>播的几率（%）</span><input v-model.number="autoDraft.voiceGreetingChance" type="number" min="0" max="100" /></label>
                  <label><span>最少几条</span><input v-model.number="autoDraft.voiceGreetingMin" type="number" min="1" max="5" /></label>
                  <label><span>最多几条</span><input v-model.number="autoDraft.voiceGreetingMax" type="number" min="1" max="5" /></label>
                </div>
              </section>
              <section class="cs-card">
                <h3>收成小框后</h3>
                <label class="cs-check"><span>小框里 TA 会自己出声</span><input v-model="autoDraft.miniVoiceEnabled" type="checkbox" /></label>
                <div class="cs-grid"><label><span>出声的几率（%）</span><input v-model.number="autoDraft.miniVoiceChance" type="number" min="0" max="100" /></label></div>
                <p class="cs-note">语音通话的小框只保留头像和名字，不额外显示语音状态。</p>
              </section>
            </template>

            <template v-else-if="callSubTab === 'video'">
              <section class="cs-card">
                <h3>视频里怎么念与收发</h3>
                <label class="cs-check"><span>自动播放语音</span><input v-model="autoDraft.videoAutoVoice" type="checkbox" /></label>
                <label class="cs-check"><span>我的语音自动转成文字</span><input v-model="autoDraft.videoAutoTranscription" type="checkbox" /></label>
                <label class="cs-check"><span>免提（麦克风常开）</span><input v-model="autoDraft.videoHandsFree" type="checkbox" /></label>
                <label class="cs-check"><span>同步聊天气泡 CSS</span><input v-model="autoDraft.videoSyncLook" type="checkbox" /></label>
                <div class="cs-grid">
                  <label><span>顺口应一声（%）</span><input v-model.number="autoDraft.videoFillerProbability" type="number" min="0" max="100" /></label>
                  <label><span>表情间隔（秒）</span><input v-model.number="autoDraft.videoExpressionInterval" type="number" min="2" max="300" /></label>
                  <label><span>表情停留（秒）</span><input v-model.number="autoDraft.videoExpressionHoldSeconds" type="number" min="0" max="120" /></label>
                  <label><span>接通那一刻（%）</span><input v-model.number="autoDraft.videoExpressionConnectChance" type="number" min="0" max="100" /></label>
                  <label><span>TA 发来消息（%）</span><input v-model.number="autoDraft.videoExpressionMessageChance" type="number" min="0" max="100" /></label>
                  <label><span>TA 回复你（%）</span><input v-model.number="autoDraft.videoExpressionReplyChance" type="number" min="0" max="100" /></label>
                </div>
              </section>
              <section class="cs-card">
                <h3>联系人表情与气泡注脚</h3>
                <label class="cs-check"><span>气泡下方的签与注脚</span><input v-model="autoDraft.videoFootEnabled" type="checkbox" /></label>
                <div class="cs-grid">
                  <label><span>气泡形状</span><select v-model="autoDraft.videoBubbleShape"><option value="follow">跟随聊天</option><option value="round">圆角</option><option value="tail">带尾</option><option value="square">方角</option><option value="sharp">直角</option></select></label>
                  <label><span>小头像形状</span><select v-model="autoDraft.videoAvatarShape"><option value="follow">跟随聊天</option><option value="circle">圆形</option><option value="rounded">圆角</option><option value="square">方形</option></select></label>
                  <label><span>小头像</span><select v-model="autoDraft.videoAvatarShow"><option value="on">显示</option><option value="off">隐藏</option></select></label>
                  <label><span>消息时间</span><select v-model="autoDraft.videoTimeShow"><option value="on">显示</option><option value="off">隐藏</option></select></label>
                  <label><span>行距</span><select v-model="autoDraft.videoRowDensity"><option value="cozy">舒适</option><option value="compact">紧凑</option></select></label>
                </div>
              </section>
            </template>
            <template v-else>
              <section class="cs-card">
                <h3>通话美化 · 背景</h3>
                <div v-if="autoDraft.callBackground" class="cs-background-preview" :style="{ backgroundImage: `url(${autoDraft.callBackground})` }"></div>
                <div class="cs-inline-actions">
                  <label class="cs-upload">选择背景图片<input type="file" accept="image/*" @change="pickAutoImage($event, 'callBackground', { title: '裁剪通话背景', aspectRatio: 9 / 16, lockAspect: true, shape: 'rect', maxSide: 1600, quality: .84 })" /></label>
                  <button v-if="autoDraft.callBackground" type="button" @click="autoDraft.callBackground = ''">清除背景</button>
                </div>
              </section>
              <section class="cs-card">
                <h3>气泡与版式</h3>
                <div class="cs-grid">
                  <label><span>气泡圆角</span><input v-model.number="autoDraft.callBubbleRadius" type="range" min="0" max="40" /><b>{{ autoDraft.callBubbleRadius }}px</b></label>
                  <label><span>气泡留白</span><input v-model.number="autoDraft.callBubblePadding" type="range" min="4" max="24" /><b>{{ autoDraft.callBubblePadding }}px</b></label>
                  <label><span>气泡不透明度</span><input v-model.number="autoDraft.callBubbleOpacity" type="range" min="30" max="100" /><b>{{ autoDraft.callBubbleOpacity }}%</b></label>
                </div>
                <div class="cs-call-preview"><div class="cs-call-bubble">通话界面预览</div></div>
                <label class="cs-field"><span>气泡 CSS（仅通话界面）</span><textarea v-model="autoDraft.callBubbleCss" rows="4" placeholder=".bubble { border-radius: 20px; }"></textarea></label>
              </section>
            </template>
          </template>

          <template v-else-if="activeTab === 'log'">
            <section class="cs-card">
              <h3>聊天记录</h3>
              <p class="cs-note">当前会话共 {{ messageCount }} 条消息。</p>
              <div class="cs-inline-actions">
                <button type="button" @click="exportChatJson">导出 JSON</button>
                <button type="button" @click="exportChatTxt">导出 TXT</button>
                <label class="cs-upload">导入聊天记录<input type="file" accept=".json,application/json" @change="importChat" /></label>
                <button type="button" @click="openChatSearch">搜索聊天记录</button>
              </div>
              <div v-if="messageCount" class="cs-inline-actions" style="margin-top:8px">
                <button type="button" class="danger-button" @click="clearChat">清空聊天记录（TA 留着）</button>
              </div>
            </section>
            <section class="cs-card danger-card"><h3>联系人管理</h3><button type="button" class="danger-button" @click="deleteContact">删除这个联系人</button></section>
          </template>

          <template v-else>
            <section class="cs-card">
              <h3>界面布局</h3>
              <p class="cs-note">所有会话通用。进入主页后可以继续拖动 APP 和组件位置。</p>
              <div class="cs-inline-actions"><button type="button" @click="openLayout">打开主页布局</button></div>
            </section>
            <section class="cs-card">
              <h3>全屏模式</h3>
              <p class="cs-note">全屏后隐藏浏览器边框，适合像手机应用一样使用。</p>
              <div class="cs-inline-actions"><button type="button" @click="toggleFullscreen">{{ isFullscreen ? '退出全屏' : '进入全屏' }}</button></div>
            </section>

            <section class="cs-card">
              <h3>聊天输入与消息</h3>
              <label class="cs-check"><span>回车键发送消息</span><input type="checkbox" :checked="!settings.enterForNewline" @change="settings.enterForNewline = !$event.target.checked" /></label>
              <label class="cs-check"><span>批量发送</span><input v-model="settings.chatTools.enabled.batchSend" type="checkbox" /></label>
              <label class="cs-check"><span>文字和图片合成一条气泡</span><input v-model="settings.mergeTextImage" type="checkbox" /></label>
              <label class="cs-check"><span>允许删除消息</span><input v-model="settings.allowMessageDelete" type="checkbox" /></label>
            </section>
          </template>
        </main>
      </section>
    </div>
  </teleport>
</template>

<style scoped>
.contact-settings-layer{position:fixed;inset:0;z-index:360;display:flex;align-items:stretch;justify-content:center;background:rgba(var(--theme-overlay-rgb),.34);backdrop-filter:blur(6px)}
.contact-settings-page{width:min(560px,100%);height:100%;display:flex;flex-direction:column;background:var(--theme-bg);color:var(--theme-text)}
.contact-settings-head{flex:none;display:grid;grid-template-columns:34px minmax(0,1fr) auto;align-items:center;gap:10px;padding:14px 14px 10px;border-bottom:1px solid var(--theme-border-soft);background:var(--theme-surface)}
.contact-settings-head>div{min-width:0;display:flex;flex-direction:column;gap:2px}.contact-settings-head span{color:var(--theme-muted);font-size:8px;letter-spacing:.12em}.contact-settings-head strong{overflow:hidden;color:var(--theme-text-strong);font-size:15px;text-overflow:ellipsis;white-space:nowrap}
.head-icon{min-width:34px;height:34px;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none;color:var(--theme-primary);font:inherit;font-size:22px;cursor:pointer}.head-icon svg{width:34px;height:34px;display:block}.head-icon.clean{border:0;background:transparent;box-shadow:none}.autosave-caption{justify-self:end;color:var(--theme-muted);font-size:8px;letter-spacing:.05em;white-space:nowrap}
.contact-settings-tabs{flex:none;display:flex;gap:7px;overflow-x:auto;padding:10px 12px;border-bottom:1px solid var(--theme-border-soft);background:var(--theme-surface)}.contact-settings-tabs button{flex:none;padding:8px 13px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-soft);color:var(--theme-muted);font:inherit;font-size:9.5px;cursor:pointer}.contact-settings-tabs button.on{border-color:var(--theme-primary);background:var(--theme-primary);color:var(--theme-inverse)}
.contact-settings-body{flex:1;min-height:0;overflow:auto;padding:14px 12px 100px}.cs-card{padding:15px;margin-bottom:12px;border:1px solid var(--theme-border-soft);border-radius:16px;background:var(--theme-surface)}.cs-card h3{margin:0 0 12px;color:var(--theme-text-strong);font-size:12.5px}.cs-subhead{margin:15px 0 8px;color:var(--theme-primary);font-size:9px;font-weight:800;letter-spacing:.04em}
.cs-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-bottom:12px}.cs-grid.probabilities{margin-top:6px}.cs-grid label,.cs-field{display:flex;flex-direction:column;gap:6px;color:var(--theme-muted);font-size:9px}.cs-field{margin-bottom:12px}.cs-grid input[type="range"],.cs-field.range input[type="range"]{width:100%;min-width:0;height:24px;min-height:0;margin:0;padding:0;border:0;background:transparent;accent-color:var(--theme-primary)}.cs-grid input,.cs-field input,.cs-field select,.cs-field textarea{width:100%;box-sizing:border-box;min-height:36px;padding:8px 10px;border:1px solid var(--theme-border-soft);border-radius:10px;background:var(--theme-soft);color:var(--theme-text);font:inherit;font-size:10px}.cs-field textarea{min-height:92px;resize:vertical}.cs-field.range{display:grid;grid-template-columns:80px minmax(0,1fr) 44px;align-items:center;margin-bottom:12px}.cs-field.range b{text-align:right;color:var(--theme-text);font-size:9px}.cs-check{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:10px 0;color:var(--theme-text);font-size:10px}.cs-check input{width:17px;height:17px;accent-color:var(--theme-primary)}
.profile-preview{display:flex;align-items:center;gap:12px;margin-bottom:16px}.profile-avatar{position:relative;flex:none;width:62px;height:62px;border-radius:50%;display:grid;place-items:center;overflow:visible;background:var(--theme-soft);font-size:20px}.profile-avatar>img:first-child{width:100%;height:100%;object-fit:cover;border-radius:50%}.profile-frame{position:absolute;left:50%;top:50%;width:120%;height:120%;object-fit:contain;transform:translate(-50%,-50%);pointer-events:none}.profile-preview>div{display:flex;flex-direction:column;gap:3px}.profile-preview strong{font-size:14px}.profile-preview small{color:var(--theme-muted);font-size:9px}
.cs-inline-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px}.cs-inline-actions button,.cs-upload{min-height:34px;padding:0 12px;border:1px solid var(--theme-border-soft);border-radius:9px;background:var(--theme-soft);color:var(--theme-primary);font:inherit;font-size:9px;font-weight:750;display:inline-flex;align-items:center;cursor:pointer}.cs-upload input{display:none}.cs-note{margin:0 0 10px;color:var(--theme-muted);font-size:9.5px;line-height:1.65}.cs-avatar-current-row{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-top:2px;padding-top:14px;border-top:1px solid var(--theme-border-soft)}.cs-avatar-current-row>div:first-child{display:flex;flex-direction:column;gap:4px;min-width:0}.cs-avatar-current-row strong{color:var(--theme-text);font-size:10px}.cs-avatar-current-row small{color:var(--theme-muted);font-size:8.5px;line-height:1.45}.cs-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;margin-bottom:12px}.cs-card-head>div{min-width:0}.cs-card-head h3{margin:0 0 5px}.cs-card-head .cs-note{margin:0}.cs-open-library{flex:none;min-height:32px;padding:0 11px;border:1px solid var(--theme-border-soft);border-radius:9px;background:var(--theme-soft);color:var(--theme-primary);font:inherit;font-size:9px;font-weight:750;cursor:pointer}.cs-avatar-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.cs-avatar-item{position:relative;aspect-ratio:1;min-width:0;border:2px solid transparent;border-radius:13px;overflow:hidden;background:var(--theme-soft)}.cs-avatar-item.current{border-color:var(--theme-primary)}.cs-avatar-pick{display:block;width:100%;height:100%;padding:0;border:0;background:transparent;cursor:pointer}.cs-avatar-pick img{width:100%;height:100%;display:block;object-fit:cover}.cs-avatar-current{position:absolute;left:6px;bottom:6px;padding:3px 7px;border-radius:999px;background:var(--theme-primary);color:var(--theme-inverse);font-size:8px;font-weight:800;pointer-events:none}.cs-avatar-remove{position:absolute;top:5px;right:5px;width:22px;height:22px;padding:0;border:0;border-radius:50%;background:rgba(0,0,0,.58);color:#fff;font-size:12px;line-height:1;cursor:pointer}.cs-avatar-empty{padding:22px 12px;margin-bottom:12px;border:1px dashed var(--theme-border);border-radius:12px;color:var(--theme-muted);font-size:9.5px;line-height:1.6;text-align:center}.cs-avatar-library-actions{margin-top:12px}.cs-bg-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.cs-bg-editor{display:flex;flex-direction:column;gap:10px;min-width:0}.cs-background-preview,.cs-moments-preview{position:relative;width:100%;aspect-ratio:16/9;border:1px solid var(--theme-border-soft);border-radius:10px;overflow:hidden;background-color:var(--theme-soft);display:grid;place-items:center;color:var(--theme-muted);font-size:9px}.cs-background-preview::before,.cs-moments-preview::before{content:'';position:absolute;inset:0;background-image:var(--preview-bg-image,none);background-size:cover;background-position:center;background-repeat:no-repeat;opacity:var(--preview-bg-opacity,1);pointer-events:none}.cs-background-preview span,.cs-moments-preview span{position:relative;z-index:1;pointer-events:none}
.cs-subtabs{display:flex;gap:7px;overflow:auto;margin-bottom:12px}.cs-subtabs button{flex:none;padding:7px 12px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-soft);color:var(--theme-muted);font:inherit;font-size:8.5px;cursor:pointer}.cs-subtabs button.on{border-color:var(--theme-primary);background:var(--theme-primary);color:var(--theme-inverse)}
.cs-call-preview{display:grid;place-items:center;min-height:86px;margin:10px 0;border:1px solid var(--theme-border-soft);border-radius:11px;background:linear-gradient(135deg,var(--theme-soft),var(--theme-pale))}.cs-call-bubble{padding:10px 14px;border-radius:18px;background:var(--theme-primary);color:var(--theme-inverse);font-size:10px}
.danger-card{border-color:rgba(200,90,90,.28)}.danger-button,.cs-inline-actions button.danger-button{min-height:30px;padding:0 11px;border:1px solid rgba(200,90,90,.3);border-radius:8px;background:rgba(200,90,90,.08);color:#b34d4d;font:inherit;font-size:8.5px;font-weight:800;cursor:pointer}.contact-settings-notice{flex:none;padding:8px 14px;background:rgba(var(--theme-primary-rgb),.08);color:var(--theme-primary);font-size:9.5px;font-weight:750}
@media(max-width:520px){.contact-settings-page{width:100%}.cs-grid,.cs-bg-grid{grid-template-columns:1fr}.contact-settings-body{padding:12px 10px 90px}.contact-settings-head{padding-top:calc(12px + env(safe-area-inset-top))}.cs-avatar-current-row,.cs-card-head{align-items:flex-start;flex-direction:column}.cs-avatar-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
</style>
