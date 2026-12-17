<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { imageFileToDataUrl } from '../image-utils'
import { sendOutgoing } from '../chat'
import SafeImage from './SafeImage.vue'
import {
  ASK_KINDS,
  ASK_MAX_OPTS,
  ASK_MAX_IMGS,
  loadAskSettings,
  saveAskSettings,
  normalizeAskSettings,
  askOptLetter,
  askKindLabel,
  askDelayMs,
  askBanLeftMs,
  askBanLeftText,
  rollAskCalm,
  rollAskBan,
  askHistoryItems,
  askHistoryAnswerText,
} from '../ask-tool'

const props = defineProps({
  conversationId: { type: String, default: '' },
  isGroup: { type: Boolean, default: false },
  partnerName: { type: String, default: 'TA' },
})
const emit = defineEmits(['close', 'notice', 'sent'])

const initial = loadAskSettings()
const kind = ref(initial.kind)
const delayMode = ref(initial.delayMode)
const delayUnit = ref(initial.delayUnit)
const keep = ref(initial.keep)
const num = ref(initial.num)
const pickMax = ref(initial.pickMax)
const imgJoin = ref(initial.imgJoin)
const naOn = ref(initial.naOn)
const naProb = ref(initial.naProb)
const randMin = ref(initial.randMin)
const randMax = ref(initial.randMax)
const randUnit = ref(initial.randUnit)
const sayOn = ref(initial.sayOn)
const sayProb = ref(initial.sayProb)
const calmOn = ref(initial.calmOn)
const calmProb = ref(initial.calmProb)
const banOn = ref(initial.banOn)
const banProb = ref(initial.banProb)
const question = ref(initial.question)
const optionsText = ref((initial.options || []).join('\n'))
const imgs = ref([...initial.imgs])
const optImgs = ref([...initial.optImgs])
const settingsOpen = ref(false)
const historyOpen = ref(false)
const historyQuery = ref('')
const notice = ref('')
const nowTick = ref(Date.now())
const questionFileInput = ref(null)
const optionFileInput = ref(null)
let noticeTimer = null
let clockTimer = null
let saveTimer = null

const isChoiceKind = computed(() => kind.value === 'choice' || kind.value === 'multi')
const banLeft = computed(() => {
  nowTick.value
  return askBanLeftMs(props.conversationId)
})
const banText = computed(() => banLeft.value > 0 ? `TA 禁用了问问他 · 还剩 ${askBanLeftText(banLeft.value)}` : '')
const hintText = computed(() => {
  if (kind.value === 'multi') return `TA 会从下面的答案里勾几个回答你（2~${pickMax.value} 个）`
  return {
    choice: 'TA 会从下面的答案里选一个回答你',
    text: 'TA 会用字卡库「主字卡」里的字卡回答（1~8 张，多张之间空一格）',
    score: 'TA 会随机给你一个 1~10 的满意度打分',
    wish: 'TA 会随机给你一个 1~10 的意愿度打分',
  }[kind.value] || ''
})
const rawLines = computed(() => optionsText.value.split(/\r?\n/).map((text) => text.trim()))
const optionRows = computed(() => {
  const lines = rawLines.value
  const images = optImgs.value
  const rows = []
  if (imgJoin.value) {
    const total = Math.max(lines.length, images.length)
    for (let i = 0; i < total; i += 1) {
      const text = lines[i] || ''
      const img = images[i] || ''
      if (text || img) rows.push({ i, text, img })
    }
  } else {
    lines.forEach((text, i) => { if (text) rows.push({ i, text, img: '' }) })
    images.forEach((img, i) => { if (img) rows.push({ i, text: '', img }) })
  }
  return rows
})
const historyItems = computed(() => {
  nowTick.value
  return askHistoryItems()
})
const filteredHistory = computed(() => {
  const q = historyQuery.value.trim().toLowerCase()
  const list = historyItems.value
  if (!q) return list
  return list.filter((item) => String(item.message?.text || '').toLowerCase().includes(q))
})
const historyCountText = computed(() => `${historyItems.value.length} 条`)

function setNotice(text) {
  notice.value = String(text || '')
  clearTimeout(noticeTimer)
  if (notice.value) noticeTimer = setTimeout(() => { notice.value = '' }, 2600)
}
function fmtHistoryTime(item) {
  const d = new Date(Number(item.ts) || Date.now())
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`
}
function buildPayload() {
  return {
    kind: kind.value,
    delayMode: delayMode.value,
    delayUnit: delayUnit.value,
    keep: keep.value,
    num: num.value,
    pickMax: pickMax.value,
    imgJoin: imgJoin.value,
    naOn: naOn.value,
    naProb: naProb.value,
    randMin: randMin.value,
    randMax: randMax.value,
    randUnit: randUnit.value,
    sayOn: sayOn.value,
    sayProb: sayProb.value,
    calmOn: calmOn.value,
    calmProb: calmProb.value,
    banOn: banOn.value,
    banProb: banProb.value,
    question: question.value.trim(),
    options: rawLines.value.slice(0, ASK_MAX_OPTS),
    imgs: [...imgs.value],
    optImgs: [...optImgs.value],
  }
}
function saveNow() {
  saveAskSettings(buildPayload())
}
function scheduleSave() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(saveNow, 300)
}
function clampInt(value, min, max, fallback) {
  const number = Math.round(Number(value))
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}
function clampDelay(value, unit, fallback) {
  return clampInt(value, 1, unit === 'm' ? 1440 : 3600, fallback)
}
function changeNumber(target, delta, min, max) {
  target.value = clampInt(Number(target.value || 0) + delta, min, max, min)
  scheduleSave()
}
function setKind(next) {
  kind.value = ASK_KINDS.includes(next) ? next : 'choice'
  scheduleSave()
}
function setDelayMode(next) {
  delayMode.value = next === 'custom' ? 'custom' : 'random'
  scheduleSave()
}
function setDelayUnit(next) {
  delayUnit.value = next === 'm' ? 'm' : 's'
  num.value = clampDelay(num.value, delayUnit.value, 5)
  scheduleSave()
}
function setRandUnit(next) {
  randUnit.value = next === 'm' ? 'm' : 's'
  randMin.value = clampDelay(randMin.value, randUnit.value, 2)
  randMax.value = clampDelay(randMax.value, randUnit.value, 8)
  if (randMax.value < randMin.value) randMax.value = randMin.value
  scheduleSave()
}
function clearQuestion() {
  question.value = ''
  imgs.value = []
  scheduleSave()
}
function clearOptions() {
  optionsText.value = ''
  optImgs.value = []
  scheduleSave()
}
function openQuestionPicker() { questionFileInput.value?.click() }
function openOptionPicker() { optionFileInput.value?.click() }
async function onQuestionFiles(event) {
  const files = Array.from(event.target.files || [])
  event.target.value = ''
  let over = 0
  for (const file of files) {
    if (imgs.value.length >= ASK_MAX_IMGS) { over += 1; continue }
    try {
      const src = await imageFileToDataUrl(file, 720, 0.82)
      if (src) imgs.value = [...imgs.value, src]
    } catch {}
  }
  if (over) setNotice(`最多 ${ASK_MAX_IMGS} 张配图，多出的 ${over} 张没加进来`)
  scheduleSave()
}
function prospectiveRowsCount(images) {
  const lines = rawLines.value
  if (!imgJoin.value) return lines.filter(Boolean).length + images.filter(Boolean).length
  let count = 0
  const total = Math.max(lines.length, images.length)
  for (let i = 0; i < total; i += 1) if (lines[i] || images[i]) count += 1
  return count
}
async function onOptionFiles(event) {
  const files = Array.from(event.target.files || [])
  event.target.value = ''
  let over = 0
  for (const file of files) {
    const current = [...optImgs.value]
    let index = -1
    if (imgJoin.value) {
      const total = Math.max(rawLines.value.length, current.length)
      for (let i = 0; i < total; i += 1) if (!current[i]) { index = i; break }
      if (index < 0) index = total
    } else {
      index = current.findIndex((item) => !item)
      if (index < 0) index = current.length
    }
    const trial = [...current]
    trial[index] = 'data:image/x'
    if (prospectiveRowsCount(trial) > ASK_MAX_OPTS) { over += 1; continue }
    try {
      const src = await imageFileToDataUrl(file, 480, 0.82)
      if (!src) continue
      const next = [...optImgs.value]
      next[index] = src
      optImgs.value = next
    } catch {}
  }
  if (over) setNotice(`最多 ${ASK_MAX_OPTS} 个答案，多出的 ${over} 张没加进来`)
  scheduleSave()
}
function removeOptionImg(index) {
  const next = [...optImgs.value]
  next[index] = ''
  optImgs.value = next
  scheduleSave()
}
function removeQuestionImg(index) {
  imgs.value = imgs.value.filter((_, i) => i !== index)
  scheduleSave()
}
function validateBeforeSend() {
  const q = question.value.trim()
  if (!q) { setNotice('先写下想问 TA 的话'); return null }
  if (isChoiceKind.value) {
    if (optionRows.value.length < 2) { setNotice('至少要有 2 个答案（文字或图片都算）'); return null }
    if (optionRows.value.length > ASK_MAX_OPTS) { setNotice(`最多 ${ASK_MAX_OPTS} 个答案，请删掉多余的`); return null }
  }
  if (kind.value === 'multi' && (pickMax.value < 2 || pickMax.value > ASK_MAX_OPTS)) {
    setNotice(`最多选几个：请填 2~${ASK_MAX_OPTS} 的整数`)
    return null
  }
  return q
}
function buildAsk(q, fromAsk = null) {
  const settings = normalizeAskSettings(buildPayload())
  const delay = askDelayMs(settings)
  const rows = optionRows.value
  return {
    kind: kind.value,
    opts: isChoiceKind.value ? rows.map((row) => row.text) : null,
    optImgs: isChoiceKind.value && rows.some((row) => row.img) ? rows.map((row) => row.img || '') : null,
    imgs: [...imgs.value],
    pickMax: kind.value === 'multi' ? pickMax.value : null,
    delay,
    dueAt: Date.now() + delay,
    status: 'waiting',
    pick: null,
    picks: null,
    cardCount: null,
    questionCreatedAt: Date.now(),
    ...(fromAsk ? { sourceAskId: fromAsk.id || '' } : {}),
  }
}
function sendAskMessage(q, ask) {
  return sendOutgoing(
    { type: 'ask', text: q, ask },
    { targetKind: props.isGroup ? 'group' : 'contact', targetId: props.conversationId, scheduleReply: false }
  )
}
function submitAsk() {
  if (banLeft.value > 0) { setNotice(banText.value); return }
  const q = validateBeforeSend()
  if (!q) return
  const settings = normalizeAskSettings(buildPayload())
  if (rollAskCalm(settings)) { setNotice('TA 说：还需静心再试一次'); return }
  const banMinutes = rollAskBan(settings, props.conversationId)
  if (banMinutes) {
    setNotice(`TA 禁用了问问他 · ${banMinutes} 分钟`)
    emit('notice', `TA 禁用了问问他 · ${banMinutes} 分钟`)
    emit('close')
    return
  }
  const ask = buildAsk(q)
  if (!sendAskMessage(q, ask)) { setNotice('发送失败，请重试'); return }
  saveNow()
  if (!keep.value) {
    question.value = ''
    optionsText.value = ''
    imgs.value = []
    optImgs.value = []
    saveAskSettings(buildPayload())
  }
  emit('sent', { question: q, ask })
  emit('close')
}
function fillFromHistory(item) {
  const message = item?.message
  const ask = message?.ask
  if (!message || !ask) return
  kind.value = ASK_KINDS.includes(ask.kind) ? ask.kind : 'choice'
  question.value = String(message.text || '')
  optionsText.value = (Array.isArray(ask.opts) ? ask.opts : []).join('\n')
  imgs.value = Array.isArray(ask.imgs) ? ask.imgs.filter(Boolean).slice(0, ASK_MAX_IMGS) : []
  optImgs.value = Array.isArray(ask.optImgs) ? ask.optImgs.filter(Boolean).slice(0, ASK_MAX_OPTS) : []
  pickMax.value = clampInt(ask.pickMax, 2, ASK_MAX_OPTS, 3)
  historyOpen.value = false
  historyQuery.value = ''
  setNotice('已把这道题填回输入区域')
  scheduleSave()
}
function reaskHistory(item) {
  if (banLeft.value > 0) { setNotice(banText.value); return }
  const message = item?.message
  const oldAsk = message?.ask
  if (!message || !oldAsk) return
  const q = String(message.text || '').trim()
  if (!q) return
  const settings = normalizeAskSettings(buildPayload())
  const delay = askDelayMs(settings)
  const ask = {
    kind: ASK_KINDS.includes(oldAsk.kind) ? oldAsk.kind : 'choice',
    opts: Array.isArray(oldAsk.opts) ? [...oldAsk.opts] : null,
    optImgs: Array.isArray(oldAsk.optImgs) ? [...oldAsk.optImgs] : null,
    imgs: Array.isArray(oldAsk.imgs) ? [...oldAsk.imgs] : [],
    pickMax: oldAsk.pickMax || null,
    delay,
    dueAt: Date.now() + delay,
    status: 'waiting',
    pick: null,
    picks: null,
    cardCount: null,
    sourceAskId: oldAsk.id || '',
  }
  if (!sendAskMessage(q, ask)) { setNotice('重新提问失败'); return }
  emit('notice', `已重新提问：${q}`)
  emit('close')
}
function continueQuestion() { if (historyOpen.value) historyOpen.value = false }
function historyAnswerText(ask) { return askHistoryAnswerText(ask) }
function toggleHistorySearch() {
  historyQuery.value = ''
  historyOpen.value = !historyOpen.value
}

watch(
  [kind, delayMode, delayUnit, keep, num, pickMax, imgJoin, naOn, naProb, randMin, randMax, randUnit, sayOn, sayProb, calmOn, calmProb, banOn, banProb, question, optionsText, imgs, optImgs],
  scheduleSave,
  { deep: true }
)
onMounted(() => {
  clockTimer = setInterval(() => { nowTick.value = Date.now() }, 15000)
})
onUnmounted(() => {
  clearTimeout(saveTimer)
  clearTimeout(noticeTimer)
  clearInterval(clockTimer)
  saveNow()
})
</script>
<template>
  <div class="ask-mask" @click.self="emit('close')">
    <section class="ask-modal" role="dialog" aria-modal="true" aria-label="问问他">
      <div class="ask-modal-body">
        <div class="ask-modal-head">
          <strong>问问他</strong>
          <span class="ask-head-acts">
            <button type="button" class="ask-set-btn" @click="settingsOpen = !settingsOpen">{{ settingsOpen ? '返回' : '设置' }}</button>
            <button type="button" class="ask-modal-close" aria-label="关闭" @click="emit('close')">×</button>
          </span>
        </div>
        <p class="ask-hint ask-top-note">当 TA 禁用了问问他，可以稍后再试；到点会自动恢复。</p>
        <div v-if="banText" class="ask-ban-banner">{{ banText }}</div>

        <div v-if="!settingsOpen" id="askEditBody">
          <div class="ask-kinds" role="tablist" aria-label="题目类型">
            <button
              v-for="k in ASK_KINDS"
              :key="k"
              type="button"
              class="ask-kind"
              :class="{ on: kind === k }"
              @click="setKind(k)"
            >{{ askKindLabel(k) }}</button>
          </div>
          <p class="ask-hint">{{ hintText }}</p>

          <label class="ask-keep">
            <span class="ask-keep-tx">重复提问<em class="ask-sub">留着这道题和选项，下次打开还在</em></span>
            <input v-model="keep" type="checkbox" />
          </label>

          <div class="ask-field">
            <label class="ask-label" for="ask-tool-question">你想问什么</label>
            <div class="ask-q-wrap">
              <input id="ask-tool-question" v-model="question" type="text" maxlength="60" autocomplete="off" />
              <button v-if="question || imgs.length" type="button" class="ask-q-clear" aria-label="清空题目" @click="clearQuestion">×</button>
              <button type="button" class="ask-q-img" :class="{ on: imgs.length }" aria-label="给题目配图" title="给题目配图（最多 3 张）" @click="openQuestionPicker">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15.5 16.5 11 8 20"/></svg>
              </button>
            </div>
            <input ref="questionFileInput" class="ask-hidden-file" type="file" accept="image/*" multiple @change="onQuestionFiles" />
            <div v-if="imgs.length" class="ask-imglist">
              <span v-for="(src, index) in imgs" :key="'qimg-' + index" class="ask-imgcell">
                <SafeImage :src="src" alt="题目配图" />
                <button type="button" class="ask-imgdel" aria-label="删掉题目配图" @click="removeQuestionImg(index)">×</button>
              </span>
            </div>
          </div>

          <div v-if="isChoiceKind" class="ask-field">
            <div class="ask-opt-head">
              <span class="ask-label">答案 <em class="ask-sub">{{ kind === 'multi' ? 'TA 会从里面勾几个回答（图也算一个答案）' : 'TA 会从里面选一个回答（图也算一个答案）' }}</em></span>
              <button type="button" class="ask-join" :class="{ on: imgJoin }" @click="imgJoin = !imgJoin">{{ imgJoin ? '图文合并' : '图文分开' }}</button>
            </div>
            <div class="ask-opts-wrap">
              <textarea v-model="optionsText" class="ask-opts-ta" rows="4" maxlength="600" aria-label="答案，每行一个" autocomplete="off"></textarea>
              <button v-if="optionsText || optImgs.length" type="button" class="ask-q-clear" aria-label="清空答案" @click="clearOptions">×</button>
              <button type="button" class="ask-q-img" :class="{ on: optionRows.some((row) => row.img) }" aria-label="给答案配图" title="给答案配图（一行一张，只配图也算一个答案）" @click="openOptionPicker">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15.5 16.5 11 8 20"/></svg>
              </button>
            </div>
            <input ref="optionFileInput" class="ask-hidden-file" type="file" accept="image/*" multiple @change="onOptionFiles" />
            <div v-if="optionRows.some((row) => row.img)" class="ask-imglist">
              <span v-for="row in optionRows.filter((item) => item.img)" :key="'oimg-' + row.i" class="ask-imgcell">
                <SafeImage :src="row.img" alt="答案配图" />
                <span class="ask-optimg-letter">{{ askOptLetter(row.i) }}</span>
                <button type="button" class="ask-imgdel" aria-label="删掉答案配图" @click="removeOptionImg(row.i)">×</button>
              </span>
            </div>
          </div>

          <div v-if="kind === 'multi'" class="ask-field">
            <span class="ask-label">最多选几个 <em class="ask-sub">TA 至少勾 2 个</em></span>
            <div class="ask-pickmax-row">
              <input v-model.number="pickMax" class="ask-time-num" type="number" min="2" :max="ASK_MAX_OPTS" aria-label="最多选几个答案" />
              <span class="ask-pickmax-unit">个</span>
            </div>
          </div>

          <div class="ask-field">
            <span class="ask-label">回答时间 <em class="ask-sub">TA 要隔多久才回答你</em></span>
            <div class="ask-time-modes" role="tablist" aria-label="回答时间模式">
              <button type="button" class="ask-time-mode" :class="{ on: delayMode === 'random' }" @click="setDelayMode('random')">随机</button>
              <button type="button" class="ask-time-mode" :class="{ on: delayMode === 'custom' }" @click="setDelayMode('custom')">自定义</button>
            </div>
            <div v-if="delayMode === 'custom'" class="ask-time-custom">
              <input v-model.number="num" class="ask-time-num" type="number" min="1" :max="delayUnit === 'm' ? 1440 : 3600" aria-label="回答时间数值" @change="num = clampDelay(num, delayUnit, 5)" />
              <div class="ask-time-units" role="tablist" aria-label="回答时间单位">
                <button type="button" class="ask-time-unit" :class="{ on: delayUnit === 's' }" @click="setDelayUnit('s')">秒</button>
                <button type="button" class="ask-time-unit" :class="{ on: delayUnit === 'm' }" @click="setDelayUnit('m')">分钟</button>
              </div>
            </div>
            <div v-else class="ask-pickmax-row">
              <input v-model.number="randMin" class="ask-time-num" type="number" min="1" :max="randUnit === 'm' ? 1440 : 3600" aria-label="随机最快" @change="randMin = clampDelay(randMin, randUnit, 2)" />
              <span class="ask-pickmax-unit ask-rand-dash">~</span>
              <input v-model.number="randMax" class="ask-time-num" type="number" min="1" :max="randUnit === 'm' ? 1440 : 3600" aria-label="随机最慢" @change="randMax = clampDelay(randMax, randUnit, 8)" />
              <div class="ask-time-units" role="tablist" aria-label="随机区间单位">
                <button type="button" class="ask-time-unit" :class="{ on: randUnit === 's' }" @click="setRandUnit('s')">秒</button>
                <button type="button" class="ask-time-unit" :class="{ on: randUnit === 'm' }" @click="setRandUnit('m')">分钟</button>
              </div>
            </div>
            <p class="ask-hint">{{ delayMode === 'random' ? '在这一段里随抽，不跟随回复节奏' : '到点后自动作答，离开这一页也会继续计时' }}</p>
          </div>

          <div v-if="historyItems.length" class="ask-hist">
            <div class="ask-hist-headrow">
              <button type="button" class="ask-hist-head" :class="{ on: historyOpen }" @click="toggleHistorySearch">历史记录 <em class="ask-sub">{{ historyCountText }}</em><i class="ask-hist-arr"></i></button>
              <button type="button" class="ask-hist-all" @click="historyOpen = true">全部记录 ›</button>
            </div>
            <div v-if="historyOpen" class="ask-hist-body">
              <div class="ask-hist-search">
                <input v-model="historyQuery" type="text" placeholder="搜索题目" autocomplete="off" aria-label="按题目搜索历史记录" />
                <button v-if="historyQuery" type="button" class="ask-hist-search-clear" aria-label="清空搜索" @click="historyQuery = ''">×</button>
              </div>
              <div v-if="filteredHistory.length" class="ask-hist-list">
                <div v-for="item in filteredHistory.slice(0, 50)" :key="item.message.id" class="ask-hist-row">
                  <button type="button" class="ask-hist-item" @click="fillFromHistory(item)">
                    <span class="ask-hist-top">
                      <span class="ask-hist-kind">{{ askKindLabel(item.message.ask?.kind) }}</span>
                      <span class="ask-hist-q">{{ item.message.text }}</span>
                      <span class="ask-hist-ts">{{ fmtHistoryTime(item) }}</span>
                    </span>
                    <span class="ask-hist-ans" :class="{ ok: item.message.ask?.status === 'answered' }">{{ historyAnswerText(item.message.ask) }}</span>
                  </button>
                  <button type="button" class="ask-hist-again" @click="reaskHistory(item)">重问</button>
                </div>
              </div>
              <div v-else class="ask-hist-empty">没有找到题目含「{{ historyQuery }}」的记录</div>
            </div>
          </div>
        </div>
        <div v-else id="askSetBody">
          <div class="ask-set-head">
            <strong>问问他 · 设置</strong>
            <button type="button" class="ask-set-back" aria-label="返回编辑" @click="settingsOpen = false">‹ 返回编辑</button>
          </div>
          <p class="ask-hint">这几样默认都开着，概率随你调；改完当场生效，下一道题就用新档。</p>

          <div class="ask-field">
            <span class="ask-label">没回答 <em class="ask-sub">TA 可能不回答你的问题</em></span>
            <label class="ask-keep ask-na-keep">
              <span class="ask-keep-tx">允许 TA 不回答<em class="ask-sub">没回答时题目与答案留在面板里，方便重新提问</em></span>
              <input v-model="naOn" type="checkbox" aria-label="允许 TA 不回答" />
            </label>
            <div v-if="naOn" class="ask-pickmax-row">
              <input v-model.number="naProb" class="ask-time-num" type="number" min="0" max="100" aria-label="不回答的概率（%）" />
              <span class="ask-pickmax-unit">% 概率不回答</span>
            </div>
          </div>

          <div class="ask-field">
            <span class="ask-label">已回答的状态语 <em class="ask-sub">TA 答完题偶发一句小话</em></span>
            <label class="ask-keep ask-na-keep">
              <span class="ask-keep-tx">回答后带一句状态语<em class="ask-sub">从「想贴贴、耳朵飞飞、假装听了、逗逗你…」里随抽一句落在卡片上</em></span>
              <input v-model="sayOn" type="checkbox" aria-label="回答后带一句状态语" />
            </label>
            <div v-if="sayOn" class="ask-pickmax-row">
              <input v-model.number="sayProb" class="ask-time-num" type="number" min="0" max="100" aria-label="回答带状态语的概率（%）" />
              <span class="ask-pickmax-unit">% 概率出现</span>
            </div>
          </div>

          <div class="ask-field">
            <span class="ask-label">静心提示 <em class="ask-sub">偶发地劝你稍后再问</em></span>
            <label class="ask-keep ask-na-keep">
              <span class="ask-keep-tx">偶尔拒绝收下这道题<em class="ask-sub">命中时 TA 说「还需静心再试一次」，题留在面板里，稍后再发</em></span>
              <input v-model="calmOn" type="checkbox" aria-label="偶尔拒绝收下这道题" />
            </label>
            <div v-if="calmOn" class="ask-pickmax-row">
              <input v-model.number="calmProb" class="ask-time-num" type="number" min="0" max="100" aria-label="静心提示的概率（%）" />
              <span class="ask-pickmax-unit">% 概率拦截</span>
            </div>
          </div>

          <div class="ask-field">
            <span class="ask-label">禁用问 TA <em class="ask-sub">TA 偶尔生气，一段时间不让问</em></span>
            <label class="ask-keep ask-na-keep">
              <span class="ask-keep-tx">偶尔禁用一段时间<em class="ask-sub">命中时 1~15 分钟随机禁用，期间打不开问问他，到点自动恢复</em></span>
              <input v-model="banOn" type="checkbox" aria-label="偶尔禁用一段时间" />
            </label>
            <div v-if="banOn" class="ask-pickmax-row">
              <input v-model.number="banProb" class="ask-time-num" type="number" min="0" max="100" aria-label="禁用的概率（%）" />
              <span class="ask-pickmax-unit">% 概率禁用</span>
            </div>
          </div>
        </div>

        <div v-if="notice" class="ask-notice">{{ notice }}</div>
      </div>

      <div class="ask-modal-row">
        <button type="button" class="ask-btn ask-cancel" @click="emit('close')">取消</button>
        <button type="button" class="ask-btn ask-send" :disabled="banLeft > 0" @click="submitAsk">发送提问</button>
      </div>
    </section>
  </div>
</template>
<style scoped>
.ask-mask{position:fixed;inset:0;z-index:360;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.45);backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px)}
@media(min-width:521px){.ask-mask{align-items:center}}
.ask-modal{width:min(420px,100%);max-height:min(92vh,760px);display:flex;flex-direction:column;overflow:hidden;background:var(--theme-surface);color:var(--theme-text);border-radius:20px 20px 0 0;box-shadow:0 -10px 34px rgba(0,0,0,.22)}
@media(min-width:521px){.ask-modal{border-radius:20px;box-shadow:0 18px 50px rgba(0,0,0,.28)}}
.ask-modal-body{flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:14px 18px 10px}
.ask-modal-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}
.ask-modal-head strong{color:var(--theme-text-strong);font-size:15px;letter-spacing:.14em}
.ask-head-acts{display:flex;align-items:center;gap:6px}
.ask-set-btn,.ask-modal-close{height:30px;border:0;border-radius:9px;background:transparent;color:var(--theme-muted);font:inherit;cursor:pointer}
.ask-set-btn{padding:0 6px;font-size:13px;letter-spacing:.04em}
.ask-modal-close{width:30px;padding:0;font-size:18px;line-height:1;display:grid;place-items:center}
.ask-set-btn:active,.ask-modal-close:active{background:var(--theme-soft)}
.ask-kinds{display:flex;gap:2px;padding:3px;margin-bottom:10px;border:1px solid var(--theme-border-soft);border-radius:12px;background:var(--theme-soft);overflow-x:auto;scrollbar-width:none}
.ask-kinds::-webkit-scrollbar{display:none}
.ask-kind{flex:1 0 auto;min-height:36px;padding:8px 10px;border:0;border-radius:9px;background:transparent;color:var(--theme-muted);font:inherit;font-size:13px;text-align:center;white-space:nowrap;cursor:pointer}
.ask-kind.on{background:var(--theme-primary);color:var(--theme-inverse);font-weight:600}
.ask-hint{margin:0 0 2px;padding:0 2px;color:var(--theme-muted);font-size:11px;line-height:1.7;word-break:break-word}
.ask-top-note{margin:-6px 0 10px}
.ask-ban-banner,.ask-notice{margin:8px 0;padding:7px 10px;border-radius:10px;background:var(--theme-pale);color:var(--theme-primary);font-size:11px;line-height:1.5;text-align:center}
.ask-field{margin-bottom:13px}
.ask-label{display:block;margin-bottom:7px;color:var(--theme-text-strong);font-size:12px;font-weight:500;letter-spacing:.04em}
.ask-sub{display:inline;margin-left:4px;color:var(--theme-muted);font-size:11px;font-style:normal;font-weight:400;letter-spacing:0}
.ask-q-wrap{position:relative;display:flex;align-items:center;background:var(--theme-soft);border:1px solid var(--theme-border-soft);border-radius:10px}
.ask-q-wrap:focus-within{border-color:var(--theme-primary)}
.ask-q-wrap input[type="text"]{flex:1;min-width:0;width:auto;padding:10px 8px 10px 12px;border:0;border-radius:0;background:transparent;box-shadow:none;font-size:14px}
.ask-q-wrap .ask-q-clear,.ask-q-wrap .ask-q-img{position:static;transform:none;flex:none}
.ask-q-wrap .ask-q-clear{margin-right:4px}
.ask-q-wrap .ask-q-img{margin-right:6px}
.ask-input-wrap input,.ask-field input[type="text"],.ask-opts-ta,.ask-time-num,.ask-hist-search input{font-family:inherit;color:var(--theme-text-strong);outline:none;-webkit-appearance:none;appearance:none}
.ask-field input[type="text"],.ask-opts-ta,.ask-time-num,.ask-hist-search input{border:1px solid var(--theme-border-soft);border-radius:10px;background:var(--theme-soft)}
.ask-field input[type="text"]:focus,.ask-opts-ta:focus,.ask-time-num:focus,.ask-hist-search input:focus{border-color:var(--theme-primary)}
.ask-q-clear,.ask-q-img{position:absolute;display:grid;place-items:center;padding:0;border:0;background:transparent;color:var(--theme-muted);cursor:pointer}
.ask-q-clear{right:8px;top:50%;transform:translateY(-50%);width:28px;height:28px;border-radius:9px;font-size:16px;line-height:1}
.ask-q-img{right:6px;top:50%;transform:translateY(-50%);width:30px;height:30px;border-radius:9px}
.ask-q-img svg{width:19px;height:19px;display:block}
.ask-q-img.on{color:var(--theme-text-strong)}
.ask-q-clear:active,.ask-q-img:active{background:var(--theme-soft)}
.ask-opt-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:7px}
.ask-opt-head .ask-label{margin-bottom:0;min-width:0}
.ask-join{flex:none;padding:3px 9px;border:1px solid var(--theme-border-soft);border-radius:999px;background:none;color:var(--theme-muted);font:inherit;font-size:11px;letter-spacing:.04em;line-height:1.4;cursor:pointer}
.ask-join.on{border-color:var(--theme-primary);color:var(--theme-text-strong)}
.ask-join:active{background:var(--theme-soft)}
.ask-opts-wrap{position:relative}
.ask-opts-ta{display:block;width:100%;min-height:96px;max-height:176px;box-sizing:border-box;padding:10px 76px 10px 12px;border-radius:10px;resize:none;overflow-y:auto;font-size:14px;line-height:1.5;white-space:pre-wrap;word-break:break-word}
.ask-opts-wrap .ask-q-clear{right:38px;top:8px;transform:none}
.ask-opts-wrap .ask-q-img{right:6px;top:8px;transform:none}
.ask-time-modes{display:flex;padding:3px;margin-bottom:9px;border:1px solid var(--theme-border-soft);border-radius:10px;background:var(--theme-soft)}
.ask-time-mode{flex:1;padding:8px 0;border:0;border-radius:8px;background:transparent;color:var(--theme-muted);font:inherit;font-size:13px;text-align:center;cursor:pointer}
.ask-time-mode.on{background:var(--theme-primary);color:var(--theme-inverse)}
.ask-time-custom{display:flex;align-items:center;gap:8px}
.ask-time-num{flex:1;min-width:0;width:100%;box-sizing:border-box;padding:10px 12px;font-size:14px;text-align:center;font-variant-numeric:tabular-nums}
.ask-time-units{display:flex;flex:none;padding:3px;border:1px solid var(--theme-border-soft);border-radius:10px;background:var(--theme-soft)}
.ask-time-unit{padding:8px 18px;border:0;border-radius:8px;background:transparent;color:var(--theme-muted);font:inherit;font-size:13px;text-align:center;cursor:pointer}
.ask-time-unit.on{background:var(--theme-primary);color:var(--theme-inverse)}
.ask-pickmax-row{display:flex;align-items:center;gap:8px}
.ask-pickmax-row .ask-time-num{flex:0 0 72px;width:72px}
.ask-pickmax-unit{flex:none;color:var(--theme-muted);font-size:13px}
.ask-rand-dash{width:10px;text-align:center}
.ask-keep{display:flex;align-items:center;gap:10px;padding:8px 0;margin:0 0 9px;cursor:pointer}
.ask-keep input[type="checkbox"]{flex:none;width:18px;height:18px;margin:0;accent-color:var(--theme-primary)}
.ask-keep-tx{flex:1;min-width:0;color:var(--theme-text-strong);font-size:12px;font-weight:500;letter-spacing:.04em;line-height:1.45}
.ask-keep-tx .ask-sub{display:block;margin-left:0;font-weight:400}
.ask-imglist{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.ask-imgcell{position:relative;width:64px;height:64px;display:grid;place-items:center;overflow:hidden;border:1px solid var(--theme-border-soft);border-radius:9px;background:var(--theme-soft)}
.ask-imgcell img{width:100%;height:100%;object-fit:cover;display:block}
.ask-imgdel{position:absolute;right:0;top:0;width:22px;height:22px;padding:0;border:0;border-radius:0 0 0 9px;background:rgba(0,0,0,.55);color:#fff;font-size:14px;line-height:1;display:grid;place-items:center;cursor:pointer}
.ask-optimg-letter{position:absolute;left:0;bottom:0;min-width:18px;height:18px;padding:0 3px;border-radius:0 9px 0 0;background:rgba(0,0,0,.55);color:#fff;font-size:11px;line-height:18px;text-align:center}
.ask-hidden-file{display:none}
.ask-set-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px}
.ask-set-head strong{color:var(--theme-text-strong);font-size:14px;letter-spacing:.14em}
.ask-set-back{padding:4px 8px;border:0;border-radius:9px;background:var(--theme-soft);color:var(--theme-muted);font:inherit;font-size:12px;cursor:pointer}
.ask-hist{margin:6px 0 8px}
.ask-hist-headrow{display:flex;align-items:center;gap:6px}
.ask-hist-head{flex:1;min-width:0;display:flex;align-items:center;gap:6px;width:100%;padding:9px 2px;border:0;background:transparent;color:var(--theme-text-strong);font:inherit;font-size:12px;font-weight:500;letter-spacing:.04em;text-align:left;cursor:pointer}
.ask-hist-head .ask-sub{margin-left:0}
.ask-hist-arr{margin-left:auto;flex:none;width:0;height:0;border-left:4.5px solid transparent;border-right:4.5px solid transparent;border-top:5px solid var(--theme-muted);transition:transform .15s}
.ask-hist-head.on .ask-hist-arr{transform:rotate(180deg)}
.ask-hist-all{flex:none;padding:6px 2px 6px 8px;border:0;background:transparent;color:var(--theme-muted);font:inherit;font-size:11px;letter-spacing:.04em;white-space:nowrap;cursor:pointer}
.ask-hist-body{padding-bottom:4px}
.ask-hist-search{position:relative;display:flex;align-items:center;margin:0 0 8px}
.ask-hist-search input{flex:1;min-width:0;width:100%;box-sizing:border-box;padding:8px 36px 8px 10px;font-size:13px}
.ask-hist-search-clear{position:absolute;right:3px;top:50%;transform:translateY(-50%);width:28px;height:28px;padding:0;border:0;border-radius:9px;background:transparent;color:var(--theme-muted);font-size:16px;line-height:1;display:grid;place-items:center;cursor:pointer}
.ask-hist-list{display:flex;flex-direction:column;gap:6px;max-height:240px;overflow-y:auto;padding:2px 0 6px}
.ask-hist-row{display:flex;align-items:stretch;gap:6px}
.ask-hist-item{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px;align-items:stretch;padding:8px 10px;border:0;border-radius:10px;background:var(--theme-soft);color:var(--theme-text);text-align:left;font:inherit;cursor:pointer}
.ask-hist-item:active{opacity:.72}
.ask-hist-top{display:flex;align-items:baseline;gap:7px;min-width:0}
.ask-hist-kind{flex:none;padding:1px 5px;border-radius:5px;background:var(--theme-border-soft);color:var(--theme-muted);font-size:11px;letter-spacing:.04em}
.ask-hist-q{flex:1;min-width:0;color:var(--theme-text-strong);font-size:12px;font-weight:500;word-break:break-word}
.ask-hist-ts{flex:none;color:var(--theme-muted);font-size:11px;font-variant-numeric:tabular-nums}
.ask-hist-ans{color:var(--theme-muted);font-size:11px;line-height:1.6;word-break:break-word}
.ask-hist-ans.ok{color:var(--theme-text-strong)}
.ask-hist-again{flex:none;width:44px;padding:0 6px;border:1px solid var(--theme-border-soft);border-radius:10px;background:var(--theme-soft);color:var(--theme-text-strong);font:inherit;font-size:12px;letter-spacing:.04em;line-height:1.35;white-space:nowrap;cursor:pointer}
.ask-hist-empty{padding:4px 0 2px;color:var(--theme-muted);font-size:11px;text-align:center}
.ask-notice{margin:8px 0 0}
.ask-modal-row{display:flex;gap:10px;flex:none;margin-top:0;padding:12px 18px calc(18px + env(safe-area-inset-bottom,0px));background:var(--theme-surface);border-top:1px solid var(--theme-border-soft)}
.ask-btn{flex:1;min-height:42px;padding:11px 0;border:0;border-radius:10px;font:inherit;font-size:13px;letter-spacing:.08em;cursor:pointer}
.ask-cancel{background:var(--theme-soft);color:var(--theme-text-strong)}
.ask-send{background:color-mix(in srgb,var(--theme-text-strong) 8%,transparent);color:var(--theme-text-strong);border:1px solid color-mix(in srgb,var(--theme-text-strong) 34%,transparent);font-weight:600}
.ask-btn:active{opacity:.6}
.ask-btn:disabled{opacity:.4;cursor:not-allowed}
@media(max-width:420px){
  .ask-modal{max-height:94vh}
  .ask-modal-body{padding:12px 14px 8px}
  .ask-modal-row{padding:10px 14px calc(14px + env(safe-area-inset-bottom,0px))}
  .ask-kind{padding:8px 7px;font-size:12px}
  .ask-time-unit{padding:8px 14px}
}
</style>
