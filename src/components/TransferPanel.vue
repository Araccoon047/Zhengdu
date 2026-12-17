<script setup>
import { computed, ref, watch } from 'vue'
import { CONTACT_AUTO_DEFAULTS, settings } from '../settings'

const props = defineProps({
  open: Boolean,
  contactId: { type: String, default: '' },
  contactName: { type: String, default: 'TA' },
  isGroup: Boolean,
  recipients: { type: Array, default: () => [] },
})
const emit = defineEmits(['close', 'send'])

const QIXI_DATES = ['2024-08-10', '2025-08-29', '2026-08-19', '2027-08-08', '2028-08-26', '2029-08-15', '2030-08-04']
const COMMON_AMOUNTS = ['5.20', '13.14', '52.00', '99.99', '131.40', '520.00']
const QIXI_AMOUNTS = ['7.77', '77.77', '777.77']

const pickedAmount = ref(null)
const customAmount = ref('')
const randomAmountText = ref('')
const note = ref('')
const showSettings = ref(false)
const formError = ref('')
const selectedRecipientId = ref('')

const partnerLabel = computed(() => props.contactName || 'TA')
const selectedRecipient = computed(() =>
  props.recipients.find((item) => item.id === selectedRecipientId.value) || props.recipients[0] || null
)
const targetName = computed(() => props.isGroup ? (selectedRecipient.value?.name || 'TA') : partnerLabel.value)
const transferChance = computed({
  get: () => {
    const auto = settings.contactAutoSettings?.[props.contactId]
    return Number(auto?.proactiveTransferChance ?? CONTACT_AUTO_DEFAULTS.proactiveTransferChance) || 0
  },
  set: (value) => {
    if (!props.contactId) return
    ensureAutoSettings()
    settings.contactAutoSettings[props.contactId].proactiveTransferChance = Math.max(0, Math.min(100, Math.round(Number(value) || 0)))
  },
})

function ensureAutoSettings() {
  if (!props.contactId) return
  if (!settings.contactAutoSettings) settings.contactAutoSettings = {}
  if (!settings.contactAutoSettings[props.contactId]) {
    settings.contactAutoSettings[props.contactId] = { ...CONTACT_AUTO_DEFAULTS }
  }
}
function isQixiToday() {
  const date = new Date()
  const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  return QIXI_DATES.includes(key)
}
function resetPanel() {
  pickedAmount.value = null
  customAmount.value = ''
  randomAmountText.value = ''
  note.value = ''
  formError.value = ''
  showSettings.value = false
  selectedRecipientId.value = props.recipients[0]?.id || ''
}
function pickAmount(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return
  pickedAmount.value = number
  customAmount.value = ''
  randomAmountText.value = ''
  formError.value = ''
}
function pickRandom() {
  const amount = Math.round(Math.random() * 20000 + 1) / 100
  pickedAmount.value = amount
  customAmount.value = ''
  randomAmountText.value = `本次随机：¥${amount.toFixed(2)}`
  formError.value = ''
}
function onCustomInput() {
  pickedAmount.value = null
  randomAmountText.value = ''
  formError.value = ''
}
function submit() {
  const custom = String(customAmount.value ?? '').trim()
  const amount = custom !== '' ? Number(custom) : pickedAmount.value
  if (amount == null || !Number.isFinite(amount) || amount < 0) {
    formError.value = '先选择或输入转账金额'
    return
  }
  if (props.isGroup && !selectedRecipient.value) {
    formError.value = '请选择要转账的联系人'
    return
  }
  emit('send', {
    amount: amount.toFixed(2),
    amountNumber: amount,
    wish: note.value.trim() || '心意',
    recipientId: props.isGroup ? selectedRecipient.value?.id || '' : '',
    recipientName: targetName.value,
  })
}
watch(() => props.open, (open) => { if (open) resetPanel() })
watch(() => props.contactId, () => { if (props.open) resetPanel() })
watch(() => props.recipients, () => {
  if (props.isGroup && !selectedRecipientId.value) selectedRecipientId.value = props.recipients[0]?.id || ''
}, { deep: true })
</script>

<template>
  <teleport to="body">
    <transition name="market-fade">
      <div v-if="open" class="market-sheet-backdrop rp-backdrop" @click.self="emit('close')">
        <section class="market-sheet rp-sheet" role="dialog" aria-modal="true" :aria-label="`转账 · ${partnerLabel}`">
          <header class="market-sheet-head">
            <div class="market-sheet-title">转账 · <b>{{ partnerLabel }}</b></div>
            <div class="market-sheet-head-actions">
              <button class="market-text-btn" type="button" @click="showSettings = !showSettings">
                {{ showSettings ? '返回' : '设置' }}
              </button>
              <button class="market-plain-close" type="button" aria-label="关闭" @click="emit('close')">✕</button>
            </div>
          </header>

          <div v-if="showSettings" class="rp-settings-scroll">
            <template v-if="!isGroup && contactId">
              <div class="rp-settings-title">TA 自动转账</div>
              <label class="rp-setting-row">
                <span>
                  TA 自动转账概率
                  <small>与联系人设置 → 主动 → 转账同步，不会叠加</small>
                </span>
                <span class="rp-setting-value">
                  <input v-model.number="transferChance" type="number" min="0" max="100" step="1" />
                  <b>%</b>
                </span>
              </label>
            </template>
            <div v-else class="gs-help">群聊中每位联系人的转账概率，请到对应联系人设置 → 主动 → 转账里调整。</div>
            <button class="rp-send" type="button" @click="showSettings = false">完成</button>
          </div>
          <div v-else class="rp-sheet-scroll">
            <label v-if="isGroup" class="rp-group-recipient">
              <span>转给</span>
              <select v-model="selectedRecipientId">
                <option v-for="member in recipients" :key="member.id" :value="member.id">{{ member.name }}</option>
              </select>
            </label>

            <div v-if="isQixiToday()" class="rp-section rp-qixi-today">
              <div class="rp-section-title">七夕特别金额 <span class="rp-qixi-tag">今天七夕</span></div>
              <div class="rp-amounts">
                <button
                  v-for="amountValue in QIXI_AMOUNTS"
                  :key="amountValue"
                  class="rp-amt"
                  :class="{ sel: pickedAmount === Number(amountValue) }"
                  type="button"
                  @click="pickAmount(amountValue)"
                >¥{{ amountValue }}</button>
              </div>
            </div>

            <div class="rp-section">
              <div class="rp-section-title">常用金额</div>
              <div class="rp-amounts">
                <button
                  v-for="amountValue in COMMON_AMOUNTS"
                  :key="amountValue"
                  class="rp-amt"
                  :class="{ sel: pickedAmount === Number(amountValue) }"
                  type="button"
                  @click="pickAmount(amountValue)"
                >¥{{ amountValue }}</button>
              </div>
            </div>

            <div class="rp-section">
              <div class="rp-section-title">随机金额</div>
              <div class="rp-amounts">
                <button class="rp-amt rp-rand" :class="{ sel: randomAmountText }" type="button" @click="pickRandom">摇一个随机金额</button>
              </div>
              <div class="rp-rand-val">{{ randomAmountText }}</div>
            </div>

            <div class="rp-section">
              <div class="rp-section-title">自定义金额</div>
              <input
                v-model="customAmount"
                class="rp-input"
                type="number"
                min="0"
                step="0.01"
                inputmode="decimal"
                placeholder="输入转账金额"
                @input="onCustomInput"
              />
            </div>

            <div class="rp-section">
              <div class="rp-section-title">转账留言</div>
              <input
                v-model="note"
                class="rp-input"
                type="text"
                maxlength="60"
                placeholder="写一句转账留言"
              />
            </div>

            <div v-if="formError" class="market-form-error">{{ formError }}</div>
            <button class="rp-send" type="button" @click="submit">发送转账</button>
          </div>
        </section>
      </div>
    </transition>
  </teleport>
</template>