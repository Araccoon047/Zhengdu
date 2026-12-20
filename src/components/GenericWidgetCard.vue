<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { listPhotos } from '../album-store'
import { backgroundLayerStyle } from '../background-style'
import { mailboxState } from '../mailbox'
import { currentTrack, musicState } from '../music-player'
import { go, store } from '../store'
import { currentLyricLine, widgetConfig, widgetSize } from '../widgets-store'
import { getMemorialById, memorialStats } from '../anniversary-store'

const props = defineProps({
  id: { type: String, required: true },
  editing: { type: Boolean, default: false },
})

const rootEl = ref(null)
const boxSize = ref({ width: 0, height: 0 })
let widgetResizeObserver = null
const now = ref(new Date())
const photos = ref([])
let clockTimer = null
let photoTimer = null

const config = computed(() => widgetConfig(props.id))
const widgetBackgroundStyle = computed(() => backgroundLayerStyle(
  config.value.background,
  Number(config.value.backgroundOpacity ?? 100)
))
const isSinglePhotoWidget = computed(() => props.id === 'photo-single-widget' || props.id === 'polaroid-widget')
const currentPhoto = computed(() => {
  if (!photos.value.length) return null
  const index = isSinglePhotoWidget.value && config.value.photoId
    ? 0
    : Math.max(0, Number(config.value.photoIndex) || 0) % photos.value.length
  return photos.value[index]
})
const POLAROID_RATIOS = { '1:1': 1, '3:4': 3 / 4, '4:3': 4 / 3, '16:9': 16 / 9, '9:16': 9 / 16 }
const polaroidRatio = computed(() => POLAROID_RATIOS[config.value.ratio] || 1)
const polaroidRotation = computed(() => {
  const value = Number(config.value.rotation) || 0
  return Math.max(-30, Math.min(30, Math.round(value / 5) * 5))
})
const polaroidFrameStyle = computed(() => {
  const rotation = polaroidRotation.value
  const ratio = polaroidRatio.value
  const width = boxSize.value.width
  const height = boxSize.value.height
  if (width > 0 && height > 0) {
    const gap = Math.max(4, Math.min(12, Math.min(width, height) * 0.05))
    const availableWidth = Math.max(1, width - gap * 2)
    const availableHeight = Math.max(1, height - gap * 2)
    let frameWidth
    let frameHeight
    if (ratio >= availableWidth / availableHeight) {
      frameWidth = availableWidth
      frameHeight = frameWidth / ratio
    } else {
      frameHeight = availableHeight
      frameWidth = frameHeight * ratio
    }
    const radians = Math.abs(rotation) * Math.PI / 180
    const cos = Math.cos(radians)
    const sin = Math.sin(radians)
    const rotatedWidth = frameWidth * cos + frameHeight * sin
    const rotatedHeight = frameWidth * sin + frameHeight * cos
    const scale = Math.min(1, availableWidth / rotatedWidth, availableHeight / rotatedHeight)
    return {
      width: `${frameWidth}px`,
      height: `${frameHeight}px`,
      transform: `rotate(${rotation}deg) scale(${scale})`,
    }
  }
  const size = widgetSize(props.id)
  const widgetRatio = size.w / size.h
  if (ratio >= widgetRatio) {
    return { width: '100%', aspectRatio: String(ratio), transform: `rotate(${rotation}deg)` }
  }
  return { height: '100%', aspectRatio: String(ratio), transform: `rotate(${rotation}deg)` }
})
function measureWidgetBox() {
  const el = rootEl.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  const nextWidth = Math.max(0, rect.width)
  const nextHeight = Math.max(0, rect.height)
  const current = boxSize.value
  if (Math.abs(current.width - nextWidth) > 0.5 || Math.abs(current.height - nextHeight) > 0.5) {
    boxSize.value = { width: nextWidth, height: nextHeight }
  }
}
const weekdays = ['日', '一', '二', '三', '四', '五', '六']
const weekDays = computed(() => Array.from({ length: 7 }, (_, index) => {
  const date = new Date(now.value)
  date.setDate(date.getDate() + index)
  return {
    key: `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`,
    weekday: weekdays[date.getDay()],
    day: date.getDate(),
    month: date.getMonth() + 1,
    today: index === 0,
  }
}))
const monthTitle = computed(() => `${now.value.getFullYear()} 年 ${now.value.getMonth() + 1} 月`)
const monthDays = computed(() => {
  const year = now.value.getFullYear()
  const month = now.value.getMonth()
  const firstWeekday = new Date(year, month, 1).getDay()
  const days = new Date(year, month + 1, 0).getDate()
  const cells = Array.from({ length: firstWeekday }, () => null)
  for (let day = 1; day <= days; day += 1) cells.push(day)
  while (cells.length % 7) cells.push(null)
  return cells
})
const clockText = computed(() => {
  const date = now.value
  const use24 = config.value.use24Hour !== false
  let hour = date.getHours()
  if (!use24) hour = hour % 12 || 12
  const parts = [String(hour).padStart(2, '0'), String(date.getMinutes()).padStart(2, '0')]
  if (config.value.showSeconds !== false) parts.push(String(date.getSeconds()).padStart(2, '0'))
  return parts.join(':')
})
const countdownRecord = computed(() => {
  if (config.value.memorialId) return getMemorialById(config.value.memorialId)
  if (!config.value.date) return getMemorialById('main')
  return null
})
const countdown = computed(() => {
  const record = countdownRecord.value
  if (record) {
    const stats = memorialStats(record, now.value)
    return {
      title: record.name || config.value.title || '倒计时',
      days: stats.days,
      prefix: stats.prefix,
      unit: stats.unit || '天',
    }
  }
  const target = new Date(`${config.value.date || ''}T00:00:00`)
  if (Number.isNaN(target.getTime())) {
    return { title: config.value.title || '倒计时', days: null, prefix: '', unit: '天' }
  }
  const today = new Date(now.value.getFullYear(), now.value.getMonth(), now.value.getDate())
  const diff = Math.ceil((target.getTime() - today.getTime()) / 86400000)
  return {
    title: config.value.title || '倒计时',
    days: Math.abs(diff),
    prefix: diff >= 0 ? '还有' : '已经过去',
    unit: '天',
  }
})
const unreadLetters = computed(() => mailboxState.letters.filter((letter) => letter.direction === 'incoming' && !letter.read).length)
const lyricLine = computed(() => currentLyricLine(currentTrack.value?.lyric || '', musicState.currentTime))
const lyricFallback = computed(() => currentTrack.value ? '这一首还没有可显示的歌词' : '还没有在放的歌')

function openTarget() {
  if (props.editing) return
  if (props.id.startsWith('photo-') || props.id === 'polaroid-widget') {
    store.albumCollectionId = 'carousel'
    go('album')
  } else if (props.id.includes('calendar')) go('journey')
  else if (props.id === 'mail-widget') go('mail')
  else if (props.id === 'lyrics-widget') go('music')
  else if (props.id === 'clock-widget') go('worldSense')
  else go('widgets')
}

async function refreshPhotos() {
  try {
    const all = await listPhotos()
    const wanted = isSinglePhotoWidget.value ? String(config.value.photoId || '') : ''
    const selected = wanted ? all.filter((photo) => String(photo.id) === wanted) : []
    photos.value = selected.length ? selected : all.filter((photo) => photo.collectionId === 'carousel')
  } catch {
    photos.value = []
  }
}

watch(() => config.value.photoId, () => {
  if (isSinglePhotoWidget.value) refreshPhotos()
})

onMounted(() => {
  refreshPhotos()
  clockTimer = setInterval(() => { now.value = new Date() }, 1000)
  photoTimer = setInterval(refreshPhotos, 12000)
  if (props.id === 'polaroid-widget') {
    measureWidgetBox()
    if (typeof ResizeObserver !== 'undefined' && rootEl.value) {
      widgetResizeObserver = new ResizeObserver(measureWidgetBox)
      widgetResizeObserver.observe(rootEl.value)
    }
  }
})
onUnmounted(() => {
  if (clockTimer) clearInterval(clockTimer)
  if (photoTimer) clearInterval(photoTimer)
  if (widgetResizeObserver) widgetResizeObserver.disconnect()
})
</script>

<template>
  <button ref="rootEl" class="generic-widget" :class="[`gw-${id}`, { editing, 'has-accent': Boolean(config.accent) }]" :style="{ '--gw-accent': config.accent || 'var(--theme-text)' }" type="button" @click="openTarget">
    <span v-if="config.background" class="gw-bg" :style="widgetBackgroundStyle" aria-hidden="true"></span>
    <template v-if="id === 'photo-single-widget'">
      <span class="gw-polaroid">
        <span class="gw-polaroid-photo">
          <img v-if="currentPhoto" :src="currentPhoto.src" :alt="currentPhoto.name || ''" :style="{ objectFit: config.fit || 'cover' }" />
          <span v-else class="gw-empty"><b>单张照片</b><small>去相册轮播合集添加照片</small></span>
        </span>
        <span class="gw-polaroid-caption">{{ config.caption || ' ' }}</span>
      </span>
    </template>

    <template v-else-if="id === 'polaroid-widget'">
      <span class="gw-polaroid-stage">
        <span class="gw-polaroid" :style="[polaroidFrameStyle, { background: config.borderColor || '#ffffff' }]">
          <span class="gw-polaroid-photo">
            <img v-if="currentPhoto" :src="currentPhoto.src" :alt="currentPhoto.name || ''" :style="{ objectFit: config.fit || 'cover' }" />
            <span v-else class="gw-empty"><b>拍立得</b><small>从相册选择一张照片</small></span>
            <span v-if="config.showCaption !== false && (config.caption || currentPhoto?.name)" class="gw-polaroid-caption">{{ config.caption || currentPhoto?.name }}</span>
          </span>
        </span>
      </span>
    </template>


    <template v-else-if="id === 'week-calendar-widget'">
      <span class="gw-head"><b>周历</b><small>{{ monthTitle }}</small></span>
      <span class="gw-week">
        <span v-for="day in weekDays" :key="day.key" :class="{ today: day.today }">
          <small>周{{ day.weekday }}</small><b>{{ day.day }}</b>
        </span>
      </span>
    </template>

    <template v-else-if="id === 'month-calendar-widget'">
      <span class="gw-head"><b>{{ monthTitle }}</b><small>月历</small></span>
      <span class="gw-month-week"><i v-for="day in weekdays" :key="day">{{ day }}</i></span>
      <span class="gw-month">
        <span v-for="(day, index) in monthDays" :key="index" :class="{ today: day === now.getDate() }">{{ day || '' }}</span>
      </span>
    </template>

    <template v-else-if="id === 'clock-widget'">
      <span class="gw-clock"><small>{{ config.label || '现在' }}</small><b>{{ clockText }}</b></span>
    </template>

    <template v-else-if="id === 'countdown-widget'">
      <span class="gw-countdown">
        <small>{{ countdown.title }}</small>
        <b v-if="countdown.days !== null">{{ countdown.days }}<i>{{ countdown.unit }}</i></b>
        <b v-else>—</b>
        <em v-if="countdown.days !== null">{{ countdown.prefix }}</em>
        <em v-else>还没有设置日期</em>
      </span>
    </template>

    <template v-else-if="id === 'mail-widget'">
      <span class="gw-mail"><i>✉</i><span><b>{{ unreadLetters ? `${unreadLetters} 封未读` : (config.emptyText || '信箱很安静') }}</b><small>{{ config.title || '未读来信' }}</small></span></span>
    </template>

    <template v-else-if="id === 'lyrics-widget'">
      <span class="gw-lyrics"><small>{{ config.title || '此刻在听' }}</small><b>{{ lyricLine || lyricFallback }}</b><em>{{ currentTrack?.name || '音乐' }}</em></span>
    </template>
  </button>
</template>

<style scoped>
.generic-widget{position:relative;box-sizing:border-box;width:100%;height:100%;min-width:0;min-height:0;padding:clamp(8px,4cqw,14px);border:1px solid var(--theme-border-soft);border-radius:var(--widget-radius,20px);background:var(--theme-surface);color:var(--theme-text);overflow:hidden;text-align:left;cursor:pointer;container-type:size}.generic-widget.editing{cursor:grab}.gw-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:7px}.gw-head b{font-size:clamp(11px,5cqw,16px)}.gw-head small{color:var(--theme-muted);font-size:clamp(7px,3cqw,9px)}
.gw-photo-single-widget{padding:0;border:0;background:transparent;border-radius:var(--widget-radius,0)}
.gw-polaroid{box-sizing:border-box;width:100%;height:100%;padding:8px 8px 10px;display:flex;flex-direction:column;gap:7px;background:#fff;color:#2f3033;border-radius:var(--widget-radius,0);box-shadow:0 10px 24px -18px rgba(0,0,0,.6)}
.gw-polaroid-photo{position:relative;flex:1;min-height:0;overflow:hidden;background:#e8e8e8;border-radius:0}
.gw-polaroid-photo>img{width:100%;height:100%;display:block;border-radius:0}
.gw-polaroid-caption{flex:none;min-height:15px;overflow:hidden;color:#444;font-size:clamp(8px,3.8cqw,11px);line-height:1.35;text-align:center;text-overflow:ellipsis;white-space:nowrap}
.gw-polaroid-widget{padding:0;border:0;background:transparent;overflow:hidden;border-radius:0!important}
.gw-polaroid-stage{position:relative;width:100%;height:100%;box-sizing:border-box;padding:0;display:flex;align-items:center;justify-content:center;overflow:hidden}
.gw-polaroid-stage .gw-polaroid{flex:none;max-width:100%;max-height:100%;padding:clamp(5px,3cqw,10px);display:flex;border-radius:0;transform-origin:50% 50%;will-change:transform;box-shadow:0 10px 24px -18px rgba(0,0,0,.6)}
.gw-polaroid-stage .gw-polaroid-photo{position:relative;flex:1;min-width:0;min-height:0;overflow:hidden;background:#e8e8e8}
.gw-polaroid-stage .gw-polaroid-photo>img{width:100%;height:100%;display:block}
.gw-polaroid-widget .gw-polaroid-caption{position:absolute;left:0;right:0;bottom:0;min-height:0;padding:5px 6px;background:linear-gradient(180deg,transparent,rgba(0,0,0,.58));color:#fff;font-size:clamp(8px,3.6cqw,11px);line-height:1.35;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}
.gw-empty{position:absolute;inset:0;display:grid;place-items:center;text-align:center;color:var(--theme-muted);font-size:10px}.gw-empty b,.gw-empty small{display:block}

.gw-week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;height:calc(100% - 27px)}.gw-week>span{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border-radius:10px;background:var(--theme-soft);color:var(--theme-muted)}.gw-week>span.today{background:var(--theme-primary);color:var(--theme-inverse)}.gw-week small{font-size:clamp(6px,2.5cqw,8px)}.gw-week b{font-size:clamp(10px,5cqw,15px)}
.gw-month-week,.gw-month{display:grid;grid-template-columns:repeat(7,1fr);gap:2px;text-align:center}.gw-month-week{color:var(--theme-muted);font-size:8px;margin-bottom:3px}.gw-month span{display:grid;place-items:center;min-height:15px;border-radius:5px;font-size:9px}.gw-month span.today{background:var(--theme-primary);color:var(--theme-inverse);font-weight:700}
.gw-clock{height:100%;display:flex;flex-direction:column;justify-content:center}.gw-clock small{color:var(--theme-muted);font-size:9px}.gw-clock b{font-size:clamp(20px,12cqw,34px);font-variant-numeric:tabular-nums;letter-spacing:-.03em}
.gw-countdown{height:100%;display:grid;grid-template-columns:1fr auto;align-items:center}.gw-countdown small{grid-column:1/-1;color:var(--theme-muted);font-size:9px}.gw-countdown b{font-size:clamp(20px,12cqw,34px)}.gw-countdown b i{font-style:normal;font-size:10px;margin-left:2px}.gw-countdown em{font-style:normal;color:var(--theme-muted);font-size:8px;text-align:right}
.gw-quote,.gw-lyrics{height:100%;display:flex;flex-direction:column;justify-content:center;gap:4px}.gw-quote i{font-style:normal;color:var(--theme-primary);font-size:17px}.gw-quote b,.gw-lyrics b{font-size:clamp(9px,4.4cqw,13px);line-height:1.45}.gw-quote small,.gw-lyrics small,.gw-lyrics em{color:var(--theme-muted);font-size:8px}.gw-lyrics em{font-style:normal;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gw-mood,.gw-mail{height:100%;display:flex;align-items:center;gap:9px}.gw-mood i,.gw-mail i{flex:none;width:34px;height:34px;display:grid;place-items:center;border-radius:12px;background:var(--theme-soft);color:var(--theme-primary);font-size:18px;font-style:normal}.gw-mood span,.gw-mail span{min-width:0;display:flex;flex-direction:column;gap:2px}.gw-mood b,.gw-mail b{font-size:clamp(10px,5cqw,14px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.gw-mood small,.gw-mail small{color:var(--theme-muted);font-size:8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gw-bg{position:absolute;inset:0;z-index:0;background-size:cover;background-position:center;background-repeat:no-repeat;pointer-events:none}
.generic-widget>.gw-clock,.generic-widget>.gw-countdown{position:relative;z-index:1}
.generic-widget.has-accent .gw-clock b,.generic-widget.has-accent .gw-countdown b{color:var(--gw-accent)}
.generic-widget.has-accent .gw-clock small,.generic-widget.has-accent .gw-countdown small,.generic-widget.has-accent .gw-countdown em{color:var(--gw-accent);opacity:.66}
</style>