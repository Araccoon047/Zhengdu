<script setup>
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { contactDisplayName, sendGroupMemberMessage, sendIncomingText } from '../chat'

const HISTORY_KEY = 'zhengdu_decision_history_v1'
const SETTINGS_KEY = 'zhengdu_decision_settings_v1'

const props = defineProps({
  conversationId: { type: String, default: '' },
  isGroup: { type: Boolean, default: false },
  members: { type: Array, default: () => [] },
})

function clamp(value, min, max, fallback) {
  const number = Math.round(Number(value))
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}
function loadDecisionSettings() {
  let saved = {}
  try { saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {} } catch {}
  return {
    replyToChat: saved.replyToChat !== false,
    thinkA: clamp(saved.thinkA, 1, 10, 3),
    thinkB: clamp(saved.thinkB, 1, 10, 3),
    maxB: clamp(saved.maxB, 1, 5, 1),
  }
}
const initialSettings = loadDecisionSettings()
const thinkA = ref(initialSettings.thinkA)
const thinkB = ref(initialSettings.thinkB)
const maxB = ref(initialSettings.maxB)
const replyToChat = ref(initialSettings.replyToChat)
const activeTab = ref('typea')
const questionA = ref('')
const questionB = ref('')
const optionsText = ref('')
const thinking = ref(false)
const activeRun = ref('')
const runSeq = ref(0)
const notice = ref('')
const lastDecision = ref(null)
const sentRunId = ref('')
const selectedMemberIds = ref([])
const history = ref(loadHistory())
const resultA = reactive({ visible: false, text: '', done: false })
const resultB = reactive({ visible: false, text: '', done: false })
let resultTimer = null
let countdownTimer = null
let noticeTimer = null
let runIdCounter = 0

function loadHistory() {
  try {
    const value = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]')
    return Array.isArray(value)
      ? value.filter((item) => item && typeof item === 'object').map((item) => ({
          id: item.id || `d_${item.ts || Date.now()}`,
          type: item.type === 'typeb' ? 'typeb' : 'typea',
          question: String(item.question || ''),
          result: String(item.result || ''),
          options: Array.isArray(item.options) ? item.options.map((text) => String(text)) : null,
          ts: Number(item.ts) || Date.now(),
        }))
      : []
  } catch { return [] }
}
function saveHistory() {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history.value.slice(0, 1000))) } catch {}
}
function stepThinkA(delta) { thinkA.value = clamp(thinkA.value + delta, 1, 10, 3); saveSettings() }
function stepThinkB(delta) { thinkB.value = clamp(thinkB.value + delta, 1, 10, 3); saveSettings() }
function stepMaxB(delta) { maxB.value = clamp(maxB.value + delta, 1, 5, 1); saveSettings() }
function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({
      replyToChat: replyToChat.value,
      thinkA: thinkA.value,
      thinkB: thinkB.value,
      maxB: maxB.value,
    }))
  } catch {}
}
function setNotice(text) {
  notice.value = String(text || '')
  clearTimeout(noticeTimer)
  if (notice.value) noticeTimer = setTimeout(() => { notice.value = '' }, 2200)
}
function clearTimers() {
  if (resultTimer) clearTimeout(resultTimer)
  if (countdownTimer) clearInterval(countdownTimer)
  resultTimer = null
  countdownTimer = null
}
function cancelPending() {
  runSeq.value += 1
  clearTimers()
  thinking.value = false
  activeRun.value = ''
}
function fmtTime(ts) {
  const d = new Date(Number(ts) || Date.now())
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`
}
function shuffle(list) {
  const arr = [...list]
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}
function optionsFromText() {
  return optionsText.value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)
}
function computeDecision(type) {
  if (type === 'typea') {
    const pool = ['是', '否', '半对', '这个我不选', '正在忙，暂未回复']
    return shuffle(pool)[0] || '是'
  }
  const options = optionsFromText()
  const pool = options.concat(['这个我不选', '正在忙，暂未回复'])
  const count = Math.max(1, Math.min(pool.length, 1 + Math.floor(Math.random() * Math.max(1, maxB.value))))
  return shuffle(pool).slice(0, count).join('、')
}
function buildReplyText(decision) {
  if (decision.type === 'typeb' && decision.options?.length) {
    return `【帮我决定】${decision.question}\n选项：\n${decision.options.map((text, index) => `${index + 1}. ${text}`).join('\n')}\n→ ${decision.result}`
  }
  return `【帮我决定】${decision.question} → ${decision.result}`
}
function sendDecisionReply(decision) {
  if (!decision || !decision.result) return
  const text = buildReplyText(decision)
  if (props.isGroup) {
    const selected = props.members.filter((member) => selectedMemberIds.value.includes(member.id))
    const targets = selected.length ? selected : props.members
    targets.forEach((member) => {
      sendGroupMemberMessage(props.conversationId, member.id, text, { sourceLabels: ['帮我决定'] })
    })
  } else {
    sendIncomingText(text, props.conversationId)
  }
  sentRunId.value = decision.id
}
function startDecision(type) {
  cancelPending()
  const question = (type === 'typea' ? questionA.value : questionB.value).trim()
  if (!question) {
    setNotice('请输入你的问题')
    return
  }
  const options = type === 'typeb' ? optionsFromText() : null
  if (type === 'typeb' && options.length < 2) {
    setNotice('至少需要 2 个选项')
    return
  }
  const seconds = type === 'typea' ? thinkA.value : thinkB.value
  const target = type === 'typea' ? resultA : resultB
  target.visible = true
  target.done = false
  target.text = `对方正在思考中… ${seconds} 秒`
  thinking.value = true
  activeRun.value = type
  sentRunId.value = ''
  const runId = ++runIdCounter
  runSeq.value = runId
  const cid = props.conversationId
  const group = props.isGroup
  let remaining = seconds
  countdownTimer = setInterval(() => {
    remaining -= 1
    if (remaining > 0) target.text = `对方正在思考中… ${remaining} 秒`
  }, 1000)
  resultTimer = setTimeout(() => {
    resultTimer = null
    if (countdownTimer) clearInterval(countdownTimer)
    countdownTimer = null
    if (runSeq.value !== runId || props.conversationId !== cid || props.isGroup !== group) return
    const result = computeDecision(type)
    target.text = result
    target.done = true
    thinking.value = false
    activeRun.value = ''
    const decision = {
      id: `d_${Date.now()}`,
      type,
      question,
      result,
      options,
      ts: Date.now(),
    }
    lastDecision.value = decision
    history.value = [decision, ...history.value].slice(0, 1000)
    saveHistory()
    if (replyToChat.value) sendDecisionReply(decision)
    setNotice('帮我决定已完成')
  }, Math.max(1, seconds) * 1000)
}

watch([thinkA, thinkB, maxB, replyToChat], saveSettings)
watch(() => props.members, (members) => {
  const ids = new Set((members || []).map((member) => member.id))
  selectedMemberIds.value = selectedMemberIds.value.filter((id) => ids.has(id))
  if (!selectedMemberIds.value.length && members?.length) selectedMemberIds.value = members.map((member) => member.id)
}, { immediate: true, deep: true })
watch(() => [props.conversationId, props.isGroup], () => {
  cancelPending()
  resultA.visible = false
  resultB.visible = false
  resultA.done = false
  resultB.done = false
})
onMounted(() => { history.value = loadHistory() })
onUnmounted(() => {
  cancelPending()
  if (noticeTimer) clearTimeout(noticeTimer)
})
</script>
<template>
  <div class="dt-panel chat-tool-body">
    <div class="dt-tabs" role="tablist" aria-label="帮我决定分类">
      <button type="button" class="dt-tab" :class="{ sel: activeTab === 'typea' }" @click="activeTab = 'typea'">是/否/半对</button>
      <button type="button" class="dt-tab" :class="{ sel: activeTab === 'typeb' }" @click="activeTab = 'typeb'">自定义选项</button>
      <button type="button" class="dt-tab" :class="{ sel: activeTab === 'history' }" @click="activeTab = 'history'">历史记录</button>
    </div>

    <div v-if="isGroup" class="dt-group-pick">
      <span>谁来回答</span>
      <div>
        <label v-for="member in members" :key="member.id">
          <input v-model="selectedMemberIds" type="checkbox" :value="member.id" />
          <b>{{ contactDisplayName(member) }}</b>
        </label>
      </div>
    </div>

    <div v-if="activeTab === 'typea'" class="dt-pane">
      <label class="dt-field">
        <span>输入你的纠结</span>
        <div class="dt-input-wrap">
          <textarea v-model="questionA" rows="3" maxlength="120" placeholder="例如：我今晚该吃火锅吗？"></textarea>
          <button v-if="questionA" type="button" class="dt-clear" aria-label="清空问题" @click="questionA = ''">✕</button>
        </div>
      </label>
      <div class="dt-row">
        <span>思考时间（秒）</span>
        <div class="dt-stepper">
          <button type="button" @click="stepThinkA(-1)">−</button>
          <output>{{ thinkA }}</output>
          <button type="button" @click="stepThinkA(1)">+</button>
        </div>
      </div>
      <button type="button" class="dt-go" :disabled="thinking && activeRun === 'typea'" @click="startDecision('typea')">让对方决定</button>
      <div v-if="resultA.visible" class="dt-result" :class="{ done: resultA.done }">{{ resultA.text }}</div>
      <div v-if="resultA.done && lastDecision?.type === 'typea' && sentRunId !== lastDecision.id" class="dt-result-actions">
        <button type="button" @click="sendDecisionReply(lastDecision)">发送到聊天</button>
      </div>
    </div>

    <div v-else-if="activeTab === 'typeb'" class="dt-pane">
      <label class="dt-field">
        <span>输入你的纠结</span>
        <div class="dt-input-wrap">
          <textarea v-model="questionB" rows="2" maxlength="120" placeholder="例如：今晚吃什么？"></textarea>
          <button v-if="questionB" type="button" class="dt-clear" aria-label="清空问题" @click="questionB = ''">✕</button>
        </div>
      </label>
      <label class="dt-field">
        <span>输入选项（每行一个）</span>
        <div class="dt-input-wrap">
          <textarea v-model="optionsText" rows="4" placeholder="吃火锅&#10;吃烧烤&#10;吃日料"></textarea>
          <button v-if="optionsText" type="button" class="dt-clear" aria-label="清空选项" @click="optionsText = ''">✕</button>
        </div>
      </label>
      <div class="dt-row">
        <span>思考时间（秒）</span>
        <div class="dt-stepper">
          <button type="button" @click="stepThinkB(-1)">−</button>
          <output>{{ thinkB }}</output>
          <button type="button" @click="stepThinkB(1)">+</button>
        </div>
      </div>
      <div class="dt-row">
        <span>最多选几个</span>
        <div class="dt-stepper">
          <button type="button" @click="stepMaxB(-1)">−</button>
          <output>{{ maxB }}</output>
          <button type="button" @click="stepMaxB(1)">+</button>
        </div>
      </div>
      <button type="button" class="dt-go" :disabled="thinking && activeRun === 'typeb'" @click="startDecision('typeb')">让对方决定</button>
      <div v-if="resultB.visible" class="dt-result" :class="{ done: resultB.done }">{{ resultB.text }}</div>
      <div v-if="resultB.done && lastDecision?.type === 'typeb' && sentRunId !== lastDecision.id" class="dt-result-actions">
        <button type="button" @click="sendDecisionReply(lastDecision)">发送到聊天</button>
      </div>
    </div>

    <div v-else class="dt-pane">
      <label class="dt-toggle">
        <span><b>结果发送到聊天</b><small>思考结束后，把 TA 的决定写进当前聊天</small></span>
        <input v-model="replyToChat" type="checkbox" />
      </label>
      <div v-if="history.length" class="dt-history">
        <div v-for="item in history" :key="item.id" class="dt-hist-item">
          <div class="dt-hist-q">{{ item.question }}</div>
          <div v-if="item.options?.length" class="dt-hist-options">选项：{{ item.options.map((text, index) => `${index + 1}. ${text}`).join('，') }}</div>
          <div class="dt-hist-result">→ {{ item.result }}</div>
          <div class="dt-hist-time">{{ fmtTime(item.ts) }}</div>
        </div>
      </div>
      <div v-else class="dt-empty">暂无帮我决定记录</div>
    </div>

    <div v-if="notice" class="dt-notice">{{ notice }}</div>
  </div>
</template>
<style scoped>
.dt-panel{display:flex;flex-direction:column;gap:10px;max-height:min(46vh,420px);overflow:auto;padding-right:2px}
.dt-tabs{display:flex;gap:8px;flex:none}
.dt-tab{flex:1;min-height:34px;padding:0 10px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-soft);color:var(--theme-muted);font:inherit;font-size:10px;font-weight:700;cursor:pointer;white-space:nowrap}
.dt-tab.sel{background:var(--theme-primary);color:var(--theme-inverse);border-color:var(--theme-primary)}
.dt-group-pick{display:flex;flex-direction:column;gap:6px;padding:9px;border:1px solid var(--theme-border-soft);border-radius:12px;background:var(--theme-soft)}
.dt-group-pick>span{color:var(--theme-muted);font-size:9px;font-weight:700}
.dt-group-pick>div{display:flex;flex-wrap:wrap;gap:6px}
.dt-group-pick label{display:flex;align-items:center;gap:4px;padding:4px 8px;border-radius:999px;background:var(--theme-surface);color:var(--theme-text);font-size:9px;cursor:pointer}
.dt-group-pick input{width:14px;height:14px;margin:0;accent-color:var(--theme-primary)}
.dt-pane{display:flex;flex-direction:column;gap:9px}
.dt-field{display:flex;flex-direction:column;gap:5px;color:var(--theme-muted);font-size:9.5px;font-weight:700}
.dt-input-wrap{position:relative}
.dt-input-wrap textarea{width:100%;box-sizing:border-box;min-height:64px;padding:9px 34px 9px 10px;border:1px solid var(--theme-border-soft);border-radius:11px;outline:none;background:var(--theme-soft);color:var(--theme-text-strong);font:inherit;font-size:11px;line-height:1.55;resize:vertical}
.dt-input-wrap textarea:focus{border-color:var(--theme-primary);background:var(--theme-surface)}
.dt-clear{position:absolute;right:8px;top:8px;width:22px;height:22px;padding:0;border:0;border-radius:50%;background:var(--theme-border-soft);color:var(--theme-muted);font-size:12px;line-height:1;cursor:pointer}
.dt-row{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:38px;color:var(--theme-text);font-size:10.5px}
.dt-stepper{display:inline-flex;align-items:center;border:1px solid var(--theme-border-soft);border-radius:999px;overflow:hidden;background:var(--theme-soft)}
.dt-stepper button{width:30px;height:30px;padding:0;border:0;background:transparent;color:var(--theme-text-strong);font-size:16px;line-height:1;cursor:pointer}
.dt-stepper output{min-width:30px;text-align:center;color:var(--theme-text-strong);font-size:11px;font-weight:800;font-variant-numeric:tabular-nums}
.dt-go{min-height:40px;padding:0 14px;border:0;border-radius:999px;background:var(--theme-primary);color:var(--theme-inverse);font:inherit;font-size:11.5px;font-weight:800;letter-spacing:.06em;cursor:pointer}
.dt-go:disabled{opacity:.5}
.dt-result{padding:10px 12px;border:1px solid var(--theme-border-soft);border-radius:12px;background:var(--theme-soft);color:var(--theme-text);font-size:11px;line-height:1.6;text-align:center}
.dt-result.done{font-size:18px;font-weight:800;color:var(--theme-primary)}
.dt-result-actions{display:flex;justify-content:flex-end}
.dt-result-actions button{min-height:30px;padding:0 10px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-surface);color:var(--theme-primary);font:inherit;font-size:9.5px;font-weight:700;cursor:pointer}
.dt-toggle{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 11px;border:1px solid var(--theme-border-soft);border-radius:12px;background:var(--theme-soft);cursor:pointer}
.dt-toggle span{display:flex;flex-direction:column;gap:2px;min-width:0}
.dt-toggle b{color:var(--theme-text-strong);font-size:11px}
.dt-toggle small{color:var(--theme-muted);font-size:9px;line-height:1.45}
.dt-toggle input{flex:none;width:18px;height:18px;margin:0;accent-color:var(--theme-primary)}
.dt-history{display:flex;flex-direction:column;gap:8px}
.dt-hist-item{padding:10px;border:1px solid var(--theme-border-soft);border-radius:12px;background:var(--theme-surface)}
.dt-hist-q{color:var(--theme-text-strong);font-size:11px;font-weight:700;line-height:1.5}
.dt-hist-options{margin-top:3px;color:var(--theme-muted);font-size:9.5px;line-height:1.5}
.dt-hist-result{margin-top:4px;color:var(--theme-primary);font-size:12px;font-weight:800;line-height:1.5}
.dt-hist-time{margin-top:4px;color:var(--theme-muted);font-size:9px}
.dt-empty{min-height:72px;display:grid;place-items:center;border:1px dashed var(--theme-border-soft);border-radius:12px;color:var(--theme-muted);font-size:10px}
.dt-notice{position:sticky;bottom:0;padding:7px 10px;border-radius:10px;background:var(--theme-pale);color:var(--theme-primary);font-size:10px;text-align:center}
@media(max-width:560px){.dt-panel{max-height:44vh}.dt-tab{font-size:9px;padding:0 6px}}
</style>
