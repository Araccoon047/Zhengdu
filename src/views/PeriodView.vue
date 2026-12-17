<script setup>
import { nextTick, onMounted, onUnmounted } from 'vue'
import { go } from '../store'
import mochiPeriodSource from '../mochi-period.js?raw'
import '../period-mochi.css'

let blobUrl = ''
let mounted = true

const CURRENT_KEYS = {
  'period-records': 'zhengdu_period_records_v1',
  'period-cfg': 'zhengdu_period_config_v1',
  'period-daily': 'zhengdu_period_daily_v1',
  'period-notify': 'zhengdu_period_notify_v1',
}

const FLOW_ALIASES = {
  '少量': 'spot', '中等': 'medium', '较多': 'heavy', '点滴': 'spot', '轻': 'light', '中': 'medium', '重': 'heavy',
}
const SYMPTOM_ALIASES = {
  '腹痛': 'cramp', '痛经': 'cramp', '腰酸': 'backache', '疲惫': 'fatigue', '疲劳': 'fatigue', '头痛': 'headache',
  '情绪波动': 'moodlow', '情绪低落': 'moodlow', '乳房胀痛': 'breast', '乳房胀': 'breast', '长痘': 'acne', '痤疮': 'acne',
  '食欲变化': 'appetite', '食欲增加': 'appetite', '失眠': 'insomnia', '易怒': 'irritable', '排卵症状': 'ovulation',
}
const MOOD_ALIASES = { '很差': 1, '低落': 2, '一般': 3, '不错': 4, '很好': 5, '平静': 3, '开心': 5, '烦躁': 2, '敏感': 2, '疲惫': 2 }

function mapDaily(raw) {
  try {
    const source = JSON.parse(raw || '{}')
    const out = {}
    for (const [day, info] of Object.entries(source || {})) {
      if (!info || typeof info !== 'object') continue
      const next = { ...info }
      next.flow = FLOW_ALIASES[next.flow] || next.flow || ''
      if (Array.isArray(next.symptoms)) next.symptoms = next.symptoms.map((item) => SYMPTOM_ALIASES[item] || item).filter(Boolean)
      if (typeof next.mood === 'string') next.mood = MOOD_ALIASES[next.mood] || 0
      out[day] = next
    }
    return out
  } catch { return {} }
}

function createMochiStore() {
  return {
    get(key) {
      if (key === 'period-cfg') {
        const raw = localStorage.getItem(CURRENT_KEYS[key])
        if (!raw) return ''
        try {
          const config = JSON.parse(raw)
          return JSON.stringify({
            cycleLen: Number(config.cycleLength) || Number(config.cycleLen) || 28,
            periodLen: Number(config.periodLength) || Number(config.periodLen) || 5,
            lutealPhase: Number(config.lutealPhase) || 14,
          })
        } catch { return '' }
      }
      if (key === 'period-daily') {
        const raw = localStorage.getItem(CURRENT_KEYS[key])
        return raw ? JSON.stringify(mapDaily(raw)) : ''
      }
      if (CURRENT_KEYS[key]) return localStorage.getItem(CURRENT_KEYS[key]) || ''
      return localStorage.getItem(`zhengdu_mochi_period:${key}`) || ''
    },
    set(key, value) {
      if (key === 'period-cfg') {
        try {
          const config = JSON.parse(value)
          localStorage.setItem(CURRENT_KEYS[key], JSON.stringify({
            cycleLength: Number(config.cycleLen) || 28,
            periodLength: Number(config.periodLen) || 5,
            lutealPhase: Number(config.lutealPhase) || 14,
          }))
        } catch {}
        return
      }
      if (CURRENT_KEYS[key]) localStorage.setItem(CURRENT_KEYS[key], String(value))
      else localStorage.setItem(`zhengdu_mochi_period:${key}`, String(value))
    },
    remove(key) {
      if (CURRENT_KEYS[key]) localStorage.removeItem(CURRENT_KEYS[key])
      else localStorage.removeItem(`zhengdu_mochi_period:${key}`)
    },
  }
}

function handleBack() {
  go('home')
}

async function runMochiPeriod() {
  window.xyStore = () => createMochiStore()
  window.idbGet = async () => null
  window.idbSet = async () => {}
  window.mochiDataPending = () => false
  window.mochiLoadingHtml = () => '<div class="period-empty">正在载入经期记录…</div>'
  window.addEventListener('zhengdu:period-back', handleBack)

  blobUrl = URL.createObjectURL(new Blob([mochiPeriodSource], { type: 'text/javascript' }))
  await import(/* @vite-ignore */ blobUrl)
  await nextTick()
  if (!mounted) return
  document.querySelector('.app[data-app="period"]')?.click()
}

onMounted(runMochiPeriod)

onUnmounted(() => {
  mounted = false
  window.removeEventListener('zhengdu:period-back', handleBack)
  if (window.__zhengduPeriodTicker) clearInterval(window.__zhengduPeriodTicker)
  delete window.__zhengduPeriodTicker
  delete window.periodRenderDeskWidget
  delete window.periodNotifyCheckNow
  delete window.periodStatus
  delete window.periodDayPhase
  delete window.periodWarmText
  for (const id of ['period-day-pop', 'period-record-pop', 'period-settings-pop', 'period-notify-pop', 'period-care-pop', 'period-report-pop', 'cc-toast']) {
    document.getElementById(id)?.remove()
  }
  document.body.classList.remove('scroll-lock')
  if (blobUrl) URL.revokeObjectURL(blobUrl)
})
</script>

<template>
  <section class="mochi-period-host">
    <div class="app mochi-period-app" data-app="period">
      <div id="page-phone" hidden></div>
      <div class="page" id="page-period">
        <div class="chat-head">
          <span class="ch-back" id="period-back">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
          </span>
          <span class="ch-name">经期记录</span>
          <span class="period-cog" id="period-cog" title="周期设置"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></span>
        </div>
        <div class="period-scroll">
          <div class="period-card glass" id="period-status-card">
            <div class="period-status-head">
              <span class="period-status-ico" id="period-status-ico"></span>
              <div>
                <div class="period-status-title" id="period-status-title">—</div>
                <div class="period-status-sub" id="period-status-sub">—</div>
              </div>
            </div>
            <div class="period-phase-bar" id="period-phase-bar"></div>
            <div class="period-action-row" id="period-action-row">
              <button class="period-btn primary" id="period-mark-start">标记今天开始</button>
              <button class="period-btn" id="period-mark-end">标记今天结束</button>
              <button class="period-btn" id="period-record-today">记录今天</button>
            </div>
          </div>
          <div class="period-card glass">
            <div class="period-month-head">
              <button class="period-month-btn" id="period-prev"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg></button>
              <span class="period-month-txt" id="period-month-txt">—</span>
              <button class="period-month-btn" id="period-next"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg></button>
            </div>
            <div class="period-legend">
              <span class="lg lg-period">经期</span>
              <span class="lg lg-predict">预测</span>
            </div>
            <div class="period-grid" id="period-grid"></div>
          </div>
          <div class="period-card glass">
            <div class="period-card-title">历史记录</div>
            <div class="period-history" id="period-history"></div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
