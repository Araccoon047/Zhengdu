<script setup>
import { computed } from 'vue'
import SafeImage from './SafeImage.vue'
import { askOptLetter } from '../ask-tool'

const props = defineProps({
  message: { type: Object, required: true },
  partnerName: { type: String, default: 'TA' },
})

const ask = computed(() => props.message?.ask || {})
const answered = computed(() => ask.value.status === 'answered')
const noAns = computed(() => answered.value && ask.value.noAns === true)
const isChoice = computed(() => ask.value.kind === 'choice' || ask.value.kind === 'multi')
const isMulti = computed(() => ask.value.kind === 'multi')
const isScore = computed(() => ask.value.kind === 'score' || ask.value.kind === 'wish')
const answerer = computed(() => String(ask.value.answeredByName || props.partnerName || 'TA'))
const stateText = computed(() => {
  if (noAns.value) return '没有回答'
  if (answered.value) return '已回答'
  return `等待 ${answerer.value} 回答…`
})
const images = computed(() => (Array.isArray(ask.value.imgs) ? ask.value.imgs.filter((src) => typeof src === 'string' && src) : []))
const optionRows = computed(() => {
  const opts = Array.isArray(ask.value.opts) ? ask.value.opts : []
  const optsImgs = Array.isArray(ask.value.optImgs) ? ask.value.optImgs : []
  const pickIdx = Number.isInteger(ask.value.pickIdx) ? ask.value.pickIdx : -1
  const picksIdx = Array.isArray(ask.value.picksIdx) ? ask.value.picksIdx : []
  const picks = Array.isArray(ask.value.picks) ? ask.value.picks : []
  const total = Math.max(opts.length, optsImgs.length)
  const rows = []
  for (let index = 0; index < total; index += 1) {
    const text = String(opts[index] || '')
    const img = typeof optsImgs[index] === 'string' ? optsImgs[index] : ''
    if (!text && !img) continue
    const picked = answered.value && !noAns.value && (isMulti.value
      ? (picksIdx.includes(index) || picks.includes(text))
      : (pickIdx >= 0 ? pickIdx === index : text && ask.value.pick === text))
    rows.push({ index, text, img, imgOnly: !text && !!img, picked })
  }
  return rows
})
const scoreValue = computed(() => {
  if (!answered.value || noAns.value || !isScore.value) return 0
  return Math.min(10, Math.max(1, Math.round(Number(ask.value.kind === 'wish' ? ask.value.wish : ask.value.score) || 0)))
})
const scoreLabel = computed(() => ask.value.kind === 'wish' ? '意愿度' : '满意度')
const parts = computed(() => (Array.isArray(ask.value.parts) ? ask.value.parts.filter(Boolean) : []))
const noteText = computed(() => {
  if (noAns.value) return `${answerer.value}${ask.value.noSay ? ' ' + ask.value.noSay : ' 这次没有回答'}`
  if (!answered.value) return ''
  if (ask.value.kind === 'choice') {
    const row = optionRows.value.find((item) => item.picked)
    const label = row ? (row.text ? `「${row.text}」` : `${askOptLetter(row.index)}（图）`) : (ask.value.pick ? `「${ask.value.pick}」` : '')
    return label ? `${answerer.value} 选了${label}` : `${answerer.value} 没答上来`
  }
  if (ask.value.kind === 'multi') {
    const labels = optionRows.value.filter((item) => item.picked).map((item) => item.text ? `「${item.text}」` : `${askOptLetter(item.index)}（图）`)
    return labels.length ? `${answerer.value} 勾了${labels.join('')}` : `${answerer.value} 没答上来`
  }
  if (isScore.value) return `${answerer.value} 给了 ${scoreValue.value} 分${scoreLabel.value}`
  return `${answerer.value} 用 ${Number(ask.value.cardCount) || parts.value.length} 张字卡回复了你`
})
</script>
<template>
  <div class="bubble ask-card-ui" :class="{ answered, 'is-multi': isMulti }">
    <div class="ask-head">
      <span class="ask-badge">问问他</span>
      <span class="ask-state">{{ stateText }}</span>
    </div>
    <p class="ask-q">{{ message.text }}</p>

    <div v-if="images.length" class="ask-card-imgs" :class="{ multi: images.length > 1 }">
      <SafeImage v-for="(src, index) in images" :key="'ask-img-' + index" :src="src" alt="题目配图" />
    </div>

    <div v-if="isChoice && optionRows.length" class="ask-opts">
      <div v-for="row in optionRows" :key="row.index" class="ask-opt" :class="{ picked: row.picked, 'is-imgonly': row.imgOnly }">
        <span class="ask-opt-letter">{{ askOptLetter(row.index) }}</span>
        <span class="ask-radio"></span>
        <SafeImage v-if="row.img" :src="row.img" alt="答案配图" class="ask-opt-thumb" />
        <span class="ask-opt-text">{{ row.text }}</span>
        <span v-if="row.picked" class="ask-opt-check">✓</span>
      </div>
    </div>

    <div v-if="isScore" class="ask-score-wrap">
      <div class="ask-score-head">
        <span>{{ scoreLabel }}</span>
        <b v-if="answered && !noAns">{{ scoreValue }}<small>/ 10</small></b>
        <em v-else-if="noAns">没有作答</em>
        <em v-else>等待评分</em>
      </div>
      <div class="ask-score" :class="{ dim: noAns }" role="img" :aria-label="answered && !noAns ? scoreLabel + ' ' + scoreValue + ' 分（满分 10 分）' : scoreLabel + '打分尺（满分 10 分）'">
        <span v-for="n in 10" :key="n" class="ask-score-cell" :class="{ lit: answered && !noAns && n <= scoreValue }">{{ n }}</span>
      </div>
    </div>

    <div v-if="parts.length" class="ask-parts">
      <span v-for="(part, index) in parts" :key="'part-' + index" class="ask-part">{{ part }}</span>
    </div>

    <div v-if="noteText" class="ask-note">{{ noteText }}</div>
    <div v-if="answered && !noAns && ask.say" class="ask-note">{{ answerer }} {{ ask.say }}</div>
  </div>
</template>
<style scoped>
.ask-card-ui{width:100%!important;min-width:0!important;max-width:100%!important;box-sizing:border-box;padding:12px 14px 11px;border:1px solid var(--theme-border-soft)!important;border-radius:16px!important;background:var(--theme-surface)!important;color:var(--theme-text)!important;box-shadow:0 4px 14px rgba(var(--theme-overlay-rgb),.04);font-size:12px;line-height:1.55}
.ask-head{display:flex;align-items:center;justify-content:space-between;gap:8px;row-gap:2px;flex-wrap:wrap;margin-bottom:7px}
.ask-badge{flex:none;padding:2px 9px;border:1px solid var(--theme-border-soft);border-radius:999px;color:var(--theme-text-strong);font-size:10px;font-weight:600;letter-spacing:.08em;white-space:nowrap}
.ask-state{flex:1;min-width:0;overflow:hidden;color:var(--theme-muted);font-size:10px;text-align:right;text-overflow:ellipsis;white-space:nowrap}
.ask-q{margin:0 0 8px;color:var(--theme-text-strong);font-size:13px;font-weight:600;line-height:1.5;word-break:break-word}
.ask-card-imgs{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 8px}
.ask-card-imgs :deep(img){width:64px;height:64px;object-fit:contain;display:block;border:1px solid var(--theme-border-soft);border-radius:8px;background:var(--theme-soft)}
.ask-opts{display:flex;flex-direction:column;gap:6px}
.ask-opt{display:flex;align-items:center;gap:8px;padding:7px 10px;border:1px solid var(--theme-border-soft);border-radius:10px;background:var(--theme-soft);color:var(--theme-text)}
.ask-opt-letter{flex:none;min-width:13px;color:var(--theme-muted);font-size:10px;font-weight:700}
.ask-radio{flex:none;position:relative;width:15px;height:15px;border:1.5px solid var(--theme-muted);border-radius:50%}
.ask-opt-thumb{flex:none;width:40px;height:40px;object-fit:contain;display:block;border:1px solid var(--theme-border-soft);border-radius:7px;background:var(--theme-surface)}
.ask-opt-text{flex:1;min-width:0;font-size:11.5px;line-height:1.45;word-break:break-word}
.ask-opt.is-imgonly .ask-opt-text{display:none}
.ask-opt-check{flex:none;color:var(--theme-primary);font-size:11px;font-weight:800}
.ask-opt.picked{border-color:var(--theme-primary);background:var(--theme-pale);color:var(--theme-text-strong)}
.ask-opt.picked .ask-opt-letter{color:var(--theme-text-strong)}
.ask-opt.picked .ask-radio{border-color:var(--theme-primary)}
.ask-opt.picked .ask-radio::after{content:'';position:absolute;inset:3px;border-radius:50%;background:var(--theme-primary)}
.ask-score-wrap{margin-top:10px;padding:9px 10px 10px;border:1px solid var(--theme-border-soft);border-radius:12px;background:var(--theme-soft)}
.ask-score-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:8px;color:var(--theme-muted);font-size:10px}
.ask-score-head span{letter-spacing:.06em;font-weight:700}
.ask-score-head b{color:var(--theme-primary);font-size:23px;line-height:1;font-weight:800;font-variant-numeric:tabular-nums}
.ask-score-head b small{margin-left:2px;color:var(--theme-muted);font-size:10px;font-weight:600}
.ask-score-head em{color:var(--theme-muted);font-size:10px;font-style:normal}
.ask-score{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px}
.ask-score.dim{opacity:.5}
.ask-score-cell{min-width:0;padding:7px 0;border:1px solid var(--theme-border-soft);border-radius:8px;background:var(--theme-surface);color:var(--theme-muted);font-size:10.5px;line-height:1.3;text-align:center;font-variant-numeric:tabular-nums}
.ask-score-cell.lit{border-color:var(--theme-primary);background:var(--theme-primary);color:var(--theme-inverse);font-weight:700}
.ask-parts{display:flex;flex-wrap:wrap;gap:5px;margin-top:8px}
.ask-part{padding:4px 8px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-soft);color:var(--theme-text);font-size:10px;line-height:1.5}
.ask-note{margin-top:7px;color:var(--theme-muted);font-size:10.5px;line-height:1.55}
.ask-card-ui.answered .ask-state{color:var(--theme-text)}
@media(max-width:420px){.ask-card-ui{min-width:0;width:100%}}
</style>
