<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { go } from '../store'
import { widgetConfig } from '../widgets-store'
import { listCarouselPhotos, listPhotos } from '../album-store'
import { cropImage } from '../image-crop'
import { habitDateKey, habitHistoryState, habitLevelOf, habitState, recordHabitVisit, scanHabitHistory } from '../habit-store'
import { latestStickyNotes } from '../sticky-store'
import { settings } from '../settings'
import { backgroundLayerStyle } from '../background-style'
import { getMemorialById, memorialStats } from '../anniversary-store'
import { refreshWeather, weatherState } from '../weather-store'
import MomentsWidgetCard from './MomentsWidgetCard.vue'
import {
  currentTrack, formatMusicTime, musicState,
  playNext, playPrev, setMusicMode, MUSIC_MODES, toggleFavorite, togglePlay,
} from '../music-player'

const props = defineProps({
  id: { type: String, required: true },
  editing: { type: Boolean, default: false },
  interactive: { type: Boolean, default: false },
})
const emit = defineEmits(['config'])

const config = computed(() => widgetConfig(props.id))
const now = ref(new Date())
function widgetOpacityPercent(value, fallback = 100) {
  const number = Number(value)
  const percent = Number.isFinite(number) ? number : fallback
  return Math.min(100, Math.max(0, percent)) / 100
}
const weatherBackgroundStyle = computed(() => backgroundLayerStyle(
  config.value.background,
  Number(config.value.backgroundOpacity ?? 52)
))
const dailyNoteBackgroundStyle = computed(() => backgroundLayerStyle(
  config.value.background,
  Number(config.value.backgroundOpacity ?? 58)
))
const widgetBackgroundStyle = computed(() => backgroundLayerStyle(
  config.value.background,
  Number(config.value.backgroundOpacity ?? 100)
))
let clockTimer = null
let weatherTimer = null

/* ---------------- 音乐 ---------------- */
const track = currentTrack
const isPlaying = computed(() => Boolean(musicState.playing))
const cover = computed(() => config.value.cover || track.value?.cover || '')
const progress = computed(() => (musicState.duration > 0
  ? Math.min(100, (musicState.currentTime / musicState.duration) * 100)
  : 0))
const isFavorite = computed(() => Boolean(track.value && musicState.favorites.includes(track.value.id)))
const currentMode = computed(() => MUSIC_MODES.find((mode) => mode.id === musicState.mode) || MUSIC_MODES[3])

function parseLyric(text) {
  const lines = []
  for (const raw of String(text || '').split(/\r?\n/)) {
    const match = raw.match(/^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)$/)
    if (!match) continue
    const content = String(match[4] || '').trim()
    if (content) lines.push({ time: Number(match[1]) * 60 + Number(match[2]) + Number(`0.${match[3] || 0}`), text: content })
  }
  return lines
}
const lyricWindow = computed(() => {
  const lines = parseLyric(track.value?.lyric)
  if (!lines.length) {
    return track.value
      ? [{ text: '这首歌还没有歌词', active: false, soft: true }, { text: '就听旋律慢慢走', active: true, soft: false }]
      : [{ text: '还没有在放的歌', active: true, soft: false }, { text: '去音乐里挑一首', active: false, soft: true }]
  }
  const time = Number(musicState.currentTime) || 0
  let active = 0
  lines.forEach((line, index) => { if (line.time <= time + 0.15) active = index })
  return [active - 1, active, active + 1]
    .filter((index) => index >= 0 && index < lines.length)
    .map((index) => ({ text: lines[index].text, active: index === active, soft: false }))
})
function cycleMode() {
  const modes = MUSIC_MODES.map((mode) => mode.id)
  setMusicMode(modes[(modes.indexOf(musicState.mode) + 1) % modes.length])
}
function fav() {
  if (track.value) toggleFavorite(track.value.id)
}

/* ---------------- 打卡墙 · 热力值 ---------------- */
const WEEK = ['日', '一', '二', '三', '四', '五', '六']
const HABIT_WEEKDAYS = ['', '一', '', '三', '', '五', '']
const habitWeeks = computed(() => { const configured = Math.floor(Number(config.value.weeks) || 0); return configured > 0 ? Math.max(4, Math.min(53, configured)) : 53 })
const habitCalendar = computed(() => {
  const today = new Date(now.value.getFullYear(), now.value.getMonth(), now.value.getDate())
  const currentWeekStart = new Date(today)
  currentWeekStart.setDate(today.getDate() - today.getDay())
  const start = new Date(currentWeekStart)
  start.setDate(currentWeekStart.getDate() - (habitWeeks.value - 1) * 7)
  const columns = []
  let previousMonth = -1
  for (let weekIndex = 0; weekIndex < habitWeeks.value; weekIndex += 1) {
    const weekStart = new Date(start)
    weekStart.setDate(start.getDate() + weekIndex * 7)
    const month = weekStart.getMonth()
    const label = weekIndex === 0 || month !== previousMonth ? `${month + 1}月` : ''
    previousMonth = month
    const days = []
    for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
      const date = new Date(weekStart)
      date.setDate(weekStart.getDate() + dayIndex)
      const key = habitDateKey(date)
      const count = habitCount(key)
      days.push({
        key,
        count,
        level: habitLevelOf(count),
        today: key === habitDateKey(today),
        future: date.getTime() > today.getTime(),
      })
    }
    columns.push({ key: habitDateKey(weekStart), label, days })
  }
  return columns
})
function habitCount(key) {
  const exact = Number(habitState.days[key]) || 0
  const manualExists = Object.prototype.hasOwnProperty.call(habitHistoryState.manual, key)
  const manual = manualExists ? Number(habitHistoryState.manual[key]) || 0 : 0
  const estimate = config.value.useHistoryEstimate === false ? 0 : (Number(habitHistoryState.estimate[key]) || 0)
  if (exact > 0) return exact + manual
  if (manualExists) return manual
  return estimate
}
const habitCells = computed(() => habitCalendar.value.flatMap((week) => week.days))
const habitToday = computed(() => habitCount(habitDateKey(new Date(now.value))))
const habitTotal = computed(() => Object.keys({ ...habitHistoryState.estimate, ...habitHistoryState.manual, ...habitState.days }).filter((key) => habitCount(key) > 0).length)
const habitRangeTotal = computed(() => habitCells.value.filter((cell) => cell.count > 0).length)
const habitStreak = computed(() => {
  const cursor = new Date(now.value.getFullYear(), now.value.getMonth(), now.value.getDate())
  if (!(habitCount(habitDateKey(cursor)) > 0)) cursor.setDate(cursor.getDate() - 1)
  let streak = 0
  while (streak < 400) {
    if (!(habitCount(habitDateKey(cursor)) > 0)) break
    streak += 1
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
})
const habitRgb = computed(() => {
  const hex = String(config.value.accent || '').trim().replace('#', '')
  const full = hex.length === 3 ? hex.split('').map((char) => char + char).join('') : hex
  if (!/^[0-9a-f]{6}$/i.test(full)) return '150,128,102'
  return `${parseInt(full.slice(0, 2), 16)},${parseInt(full.slice(2, 4), 16)},${parseInt(full.slice(4, 6), 16)}`
})
function habitTint(level) {
  if (!level) return ''
  const alpha = [0, 0.2, 0.36, 0.56, 0.8][level]
  return `rgba(${habitRgb.value},${alpha})`
}
function habitCellTitle(cell) {
  if (!cell.count) return `${cell.key} · 没有记录`
  const exact = Number(habitState.days[cell.key]) || 0
  const manual = Object.prototype.hasOwnProperty.call(habitHistoryState.manual, cell.key)
  const estimated = !exact && !manual && Number(habitHistoryState.estimate[cell.key]) > 0
  const source = exact ? `真实打卡 ${exact} 次` : (manual ? '手动补录' : '历史活跃度估算')
  return `${cell.key} · ${source}${estimated ? ` · 来自 ${habitHistoryState.sources[cell.key]?.slice(0, 2).join('、') || '已有数据'}` : ''}`
}

/* ---------------- 记账 ---------------- */
const ledger = ref({ expense: 0, income: 0, budget: 0 })
const ledgerMonth = computed(() => `${now.value.getMonth() + 1} 月`)
const ledgerPercent = computed(() => (ledger.value.budget > 0
  ? Math.min(100, (ledger.value.expense / ledger.value.budget) * 100)
  : 0))
function loadLedger() {
  try {
    const records = JSON.parse(localStorage.getItem('zhengdu_accounting_records_v1') || '[]')
    const budget = Number(JSON.parse(localStorage.getItem('zhengdu_accounting_budget_v1') || '0')) || 0
    const year = now.value.getFullYear()
    const month = String(now.value.getMonth() + 1).padStart(2, '0')
    const prefix = `${year}-${month}`
    const list = Array.isArray(records) ? records.filter((item) => String(item?.date || '').startsWith(prefix)) : []
    ledger.value = {
      expense: list.filter((item) => item.type === 'expense').reduce((sum, item) => sum + Number(item.amount || 0), 0),
      income: list.filter((item) => item.type === 'income').reduce((sum, item) => sum + Number(item.amount || 0), 0),
      budget,
    }
  } catch {
    ledger.value = { expense: 0, income: 0, budget: 0 }
  }
}

/* ---------------- 时钟 / 相框 / 便签 ---------------- */
const clockText = computed(() => {
  let hour = now.value.getHours()
  if (config.value.use24Hour === false) hour = hour % 12 || 12
  const parts = [String(hour).padStart(2, '0'), String(now.value.getMinutes()).padStart(2, '0')]
  if (config.value.showSeconds) parts.push(String(now.value.getSeconds()).padStart(2, '0'))
  return parts.join(':')
})
const dateText = computed(() => `${now.value.getMonth() + 1} 月 ${now.value.getDate()} 日 · 周${WEEK[now.value.getDay()]}`)
const dateShort = computed(() => `${String(now.value.getMonth() + 1).padStart(2, '0')}-${String(now.value.getDate()).padStart(2, '0')}`)
const weekdayText = computed(() => `周${WEEK[now.value.getDay()]}`)
const fullDate = computed(() => `${now.value.getFullYear()}-${String(now.value.getMonth() + 1).padStart(2, '0')}-${String(now.value.getDate()).padStart(2, '0')}`)
const stickyDate = computed(() => `${now.value.getMonth() + 1}.${String(now.value.getDate()).padStart(2, '0')}`)

/* ---------------- 简约时钟 / 日历 ---------------- */
const clockSecondsText = computed(() => {
  const parts = [
    String(now.value.getHours()).padStart(2, '0'),
    String(now.value.getMinutes()).padStart(2, '0'),
  ]
  if (config.value.showSeconds !== false) parts.push(String(now.value.getSeconds()).padStart(2, '0'))
  return parts.join(':')
})
const clockAngles = computed(() => {
  const hour = now.value.getHours() % 12
  const minute = now.value.getMinutes()
  const second = now.value.getSeconds()
  return {
    hour: hour * 30 + minute * 0.5,
    minute: minute * 6 + second * 0.1,
    second: second * 6,
  }
})
const weekdayCn = computed(() => `星期${WEEK[now.value.getDay()]}`)
const weekStrip = computed(() => {
  const list = []
  for (let offset = -3; offset <= 3; offset += 1) {
    const date = new Date(now.value.getFullYear(), now.value.getMonth(), now.value.getDate() + offset)
    const key = habitDateKey(date)
    list.push({ key, day: date.getDate(), today: offset === 0 })
  }
  return list
})
const showWeekStrip = computed(() => config.value.showWeek !== false)

/* ---------------- 备忘便签 / 日记 ---------------- */
const memoNote = computed(() => {
  const selectedId = String(config.value.stickyNoteId || '')
  const selected = selectedId ? latestStickyNotes.value.find((note) => note.id === selectedId) : null
  return selected || latestStickyNotes.value[0] || null
})
const memoLines = computed(() => {
  const noteLines = String(memoNote.value?.text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (noteLines.length) return noteLines
  return [config.value.line1, config.value.line2, config.value.line3, config.value.line4]
    .map((line) => String(line || '').trim())
    .filter(Boolean)
})
const memoPhoto = computed(() => {
  if (config.value.showPhoto === false) return ''
  return config.value.photo || albumPhotos.value[0]?.src || ''
})
const memoBackgroundStyle = computed(() => backgroundLayerStyle(
  config.value.background,
  Number(config.value.backgroundOpacity ?? 72)
))
const diaryDate = computed(() => {
  const custom = String(config.value.dateText || '').trim()
  if (custom) return custom
  return `${String(now.value.getDate()).padStart(2, '0')}/${String(now.value.getMonth() + 1).padStart(2, '0')}`
})

/* ---------------- 周历 / 半月历 / 时间面板 ---------------- */
const EN_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const EN_SHORT = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const EN_MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const weekdayEn = computed(() => EN_WEEK[now.value.getDay()])
const monthEn = computed(() => EN_MONTH[now.value.getMonth()])
const dayPadded = computed(() => String(now.value.getDate()).padStart(2, '0'))
const slashDate = computed(() => `${String(now.value.getFullYear()).slice(2)}/${String(now.value.getMonth() + 1).padStart(2, '0')}/${String(now.value.getDate()).padStart(2, '0')}`)
const timeHM = computed(() => `${String(now.value.getHours()).padStart(2, '0')}:${String(now.value.getMinutes()).padStart(2, '0')}`)
const panelDate = computed(() => `${String(now.value.getMonth() + 1).padStart(2, '0')}-${String(now.value.getDate()).padStart(2, '0')}`)
const weatherLabel = computed(() => weatherState.condition || (weatherState.loading ? '获取中' : '天气'))
const weatherTemp = computed(() => (weatherState.temp == null ? '--' : `${weatherState.temp}°`))
const weatherTempC = computed(() => (weatherState.temp == null ? '--' : `${weatherState.temp}°C`))

const weekCells = computed(() => {
  const today = new Date(now.value.getFullYear(), now.value.getMonth(), now.value.getDate())
  const mondayOffset = (today.getDay() + 6) % 7
  const start = new Date(today)
  start.setDate(today.getDate() - mondayOffset)
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(start)
    date.setDate(start.getDate() + i)
    return {
      key: habitDateKey(date),
      index: i + 1,
      label: `周${WEEK[date.getDay()]}`,
      today: i === mondayOffset,
    }
  })
})
const weekLetters = computed(() => {
  const startSunday = config.value.startSunday !== false
  const todayIndex = startSunday ? now.value.getDay() : (now.value.getDay() + 6) % 7
  return Array.from({ length: 7 }, (_, i) => {
    const idx = startSunday ? i : (i + 1) % 7
    return { key: `${idx}`, label: EN_SHORT[idx], today: i === todayIndex }
  })
})
const halfMonthCells = computed(() => {
  const today = new Date(now.value.getFullYear(), now.value.getMonth(), now.value.getDate())
  const start = new Date(today)
  start.setDate(today.getDate() - 3)
  return Array.from({ length: 14 }, (_, i) => {
    const date = new Date(start)
    date.setDate(start.getDate() + i)
    return {
      key: habitDateKey(date),
      day: date.getDate(),
      label: WEEK[date.getDay()],
      today: date.getTime() === today.getTime(),
    }
  })
})
const panelBgStyle = computed(() => {
  const layer = backgroundLayerStyle(config.value.background, Number(config.value.backgroundOpacity ?? 100))
  return layer
    ? { ...layer, backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' }
    : null
})
const panelDim = computed(() => Math.max(0, Math.min(70, Number(config.value.dim ?? 26))))

/* ---------------- 情侣向 / 纪念日联动 ---------------- */
const selectedMemorial = computed(() => getMemorialById(config.value.memorialId || 'main'))
const selectedMemorialStats = computed(() => memorialStats(selectedMemorial.value, now.value))
const coupleDays = computed(() => selectedMemorialStats.value.days == null ? '0' : String(selectedMemorialStats.value.days))
const coupleDate = computed(() => selectedMemorialStats.value.dateText || `${now.value.getFullYear()}/${String(now.value.getMonth() + 1).padStart(2, '0')}/${String(now.value.getDate()).padStart(2, '0')}`)
const coupleMonth = computed(() => selectedMemorialStats.value.month || `${now.value.getFullYear()}-${String(now.value.getMonth() + 1).padStart(2, '0')}`)
const coupleMonthNum = computed(() => selectedMemorialStats.value.monthNum || String(now.value.getMonth() + 1).padStart(2, '0'))
function snowFlake(index) {
  const size = 2 + (index % 3)
  return {
    left: `${(index * 37 + 11) % 100}%`,
    width: `${size}px`,
    height: `${size}px`,
    animationDelay: `${-((index % 9) * 1.4)}s`,
    animationDuration: `${7 + (index % 5) * 1.6}s`,
    opacity: 0.35 + (index % 4) * 0.14,
  }
}

/* ---------------- 照片类 ---------------- */
const albumPhotos = ref([])
const photoIndex = ref(0)
let photoTimer = null
let photoTick = 0

async function loadAlbumPhotos() {
  try {
    albumPhotos.value = await listCarouselPhotos()
  } catch {
    albumPhotos.value = []
  }
}
const photoSlots = computed(() => {
  const fallback = albumPhotos.value.map((item) => item?.src).filter(Boolean)
  const pick = (key, index) => config.value[key] || fallback[index] || ''
  return [
    { src: pick('photo1', 0), cap: config.value.cap1 || '' },
    { src: pick('photo2', 1), cap: config.value.cap2 || '' },
    { src: pick('photo3', 2), cap: config.value.cap3 || '' },
  ]
})
const slides = computed(() => photoSlots.value.map((slot) => slot.src).filter(Boolean))
const slideIndex = computed(() => (slides.value.length ? photoIndex.value % slides.value.length : 0))
const dailyPhoto = computed(() => config.value.photo || albumPhotos.value[0]?.src || '')

/* ---------------- 便签 App 联动 ---------------- */
function stickyTextOf(noteId) {
  const id = String(noteId || '')
  if (!id) return ''
  const note = latestStickyNotes.value.find((item) => item.id === id)
  return note ? String(note.text || '').trim() : ''
}
const stickyFirst = computed(() =>
  stickyTextOf(config.value.stickyNoteId) || String(latestStickyNotes.value[0]?.text || '').trim()
)
const stickySecond = computed(() =>
  stickyTextOf(config.value.stickyNoteId2) || String(latestStickyNotes.value[1]?.text || '').trim()
)

function tickPhoto() {
  photoTick += 1
  const seconds = Math.max(2, Math.min(12, Number(config.value.interval) || 4))
  if (photoTick % seconds === 0) photoIndex.value += 1
}

/* ---------------- 直接换图（走设备相册 / 文件选择） ---------------- */
const fileInput = ref(null)
const pendingTargets = ref([])
const pickingPhoto = ref(false)
const photoSourceOpen = ref(false)
const photoSourceAlbumOpen = ref(false)
const photoSourceLoading = ref(false)
const photoSourcePhotos = ref([])
const photoSourceSelected = ref([])
const photoSourceNotice = ref('')

function squareCrop(title = '裁剪照片', shape = 'rect') {
  return { title, shape, lockAspect: true, aspectRatio: 1, maxSide: 900, quality: 0.86 }
}
function portraitCrop(title = '裁剪照片', aspectRatio = 4 / 5) {
  return { title, lockAspect: true, aspectRatio, maxSide: 1200, quality: 0.86 }
}
function wideCrop(title = '裁剪照片', aspectRatio = 4 / 3) {
  return { title, lockAspect: true, aspectRatio, maxSide: 1400, quality: 0.86 }
}

function pickDevicePhotos(keys, options = {}) {
  if (!props.interactive) return
  const list = (Array.isArray(keys) ? keys : [keys]).filter(Boolean)
  if (!list.length) return
  pendingTargets.value = list.map((key) => ({
    key,
    options: typeof options === 'function' ? options(key) : options,
  }))
  photoSourceOpen.value = true
  photoSourceAlbumOpen.value = false
  photoSourcePhotos.value = []
  photoSourceSelected.value = []
  photoSourceNotice.value = ''
}

function closePhotoSource() {
  photoSourceOpen.value = false
  photoSourceAlbumOpen.value = false
  photoSourceLoading.value = false
  photoSourceNotice.value = ''
  photoSourceSelected.value = []
}

function openSystemPhotoPicker() {
  const input = fileInput.value
  if (!input) return
  photoSourceOpen.value = false
  photoSourceAlbumOpen.value = false
  input.value = ''
  input.multiple = pendingTargets.value.length > 1
  input.click()
}

async function showPhotoAppPicker() {
  photoSourceAlbumOpen.value = true
  photoSourceLoading.value = true
  photoSourceNotice.value = ''
  photoSourceSelected.value = []
  try {
    photoSourcePhotos.value = await listPhotos()
  } catch {
    photoSourcePhotos.value = []
    photoSourceNotice.value = '读取照片 APP 失败，请改从系统相册上传'
  } finally {
    photoSourceLoading.value = false
  }
}

function togglePhotoSourcePhoto(photo) {
  const id = String(photo?.id ?? photo)
  if (!id) return
  const limit = Math.max(1, pendingTargets.value.length)
  if (photoSourceSelected.value.includes(id)) {
    photoSourceSelected.value = photoSourceSelected.value.filter((item) => item !== id)
  } else if (limit === 1) {
    photoSourceSelected.value = [id]
  } else if (photoSourceSelected.value.length < limit) {
    photoSourceSelected.value = [...photoSourceSelected.value, id]
  } else {
    photoSourceSelected.value = [...photoSourceSelected.value.slice(1), id]
  }
  photoSourceNotice.value = ''
}

function applyPhotoAppSelection() {
  const targets = pendingTargets.value
  const selected = photoSourceSelected.value
    .map((id) => photoSourcePhotos.value.find((photo) => String(photo.id) === String(id)))
    .filter((photo) => photo?.src)
  if (!selected.length) {
    photoSourceNotice.value = '请先选择一张照片'
    return
  }
  const patch = {}
  selected.slice(0, targets.length).forEach((photo, index) => {
    const key = targets[index]?.key
    if (key) patch[key] = photo.src
  })
  if (!Object.keys(patch).length) {
    photoSourceNotice.value = '没有可应用的照片'
    return
  }
  emit('config', patch)
  closePhotoSource()
}

async function onDevicePhotos(event) {
  const files = Array.from(event.target.files || [])
  event.target.value = ''
  if (!files.length) return
  const targets = pendingTargets.value.slice(0, files.length)
  const patch = {}
  pickingPhoto.value = true
  try {
    for (let i = 0; i < targets.length; i += 1) {
      try {
        const target = targets[i]
        const dataUrl = await cropImage(files[i], target.options)
        if (dataUrl) patch[target.key] = dataUrl
      } catch { /* 单张失败或取消就跳过 */ }
    }
    if (Object.keys(patch).length) emit('config', patch)
  } finally {
    pickingPhoto.value = false
  }
}

/* ---------------- 跳转 ---------------- */
const musicWidgets = new Set(['music-vinyl-wide', 'music-tv-wide', 'music-vinyl-square', 'music-disc-square', 'music-mist-wide'])
const dailyNoteWidgets = new Set(['daily-note-mini', 'daily-note-wide', 'daily-note-large', 'memo-mini-widget', 'memo-wide-widget'])
function openTarget() {
  if (!props.interactive) return
  if (musicWidgets.has(props.id)) go('music')
  else if (props.id === 'ledger-widget') go('accounting')
  else if (props.id === 'habit-widget') return
  else if (dailyNoteWidgets.has(props.id)) go('sticky')
  else if (props.id === 'moments-widget') go('moments')
  else go('widgets')
}

onMounted(() => {
  scanHabitHistory()
  recordHabitVisit()
  clockTimer = setInterval(() => { now.value = new Date(); recordHabitVisit() }, 1000)
  photoTimer = setInterval(tickPhoto, 1000)
  loadLedger()
  loadAlbumPhotos()
  if (['weather-widget', 'week-avatar-widget', 'time-panel-widget', 'minimal-weather-time-widget'].includes(props.id)) {
    refreshWeather()
    weatherTimer = setInterval(() => refreshWeather(true), 30 * 60 * 1000)
  }
  window.addEventListener('focus', loadLedger)
  document.addEventListener('visibilitychange', loadLedger)
})
onUnmounted(() => {
  if (clockTimer) clearInterval(clockTimer)
  if (photoTimer) clearInterval(photoTimer)
  if (weatherTimer) clearInterval(weatherTimer)
  window.removeEventListener('focus', loadLedger)
  document.removeEventListener('visibilitychange', loadLedger)
})
</script>

<template>
  <MomentsWidgetCard
    v-if="id === 'moments-widget'"
    :interactive="interactive"
    :editing="editing"
  />
  <section
    v-else
    class="extra-widget"
    :class="[`xw-${id}`, `style-${config.style || ''}`, { 'is-static': !interactive, 'has-name': config.showInfo }]"
    :style="{
      '--xw-accent': config.accent || 'var(--theme-primary)',
      '--xw-bg': config.bg || 'var(--theme-surface)',
      '--xw-disc': config.discColor || '#141414',
      '--xw-paper': config.paper || '#fdf0c4',
      '--xw-ink': config.ink || '#4b3f2f',
      '--xw-frame': config.frame || '#ffffff',
    }"
    @click="openTarget"
  >
    <input ref="fileInput" class="xw-file" type="file" accept="image/*" tabindex="-1" aria-hidden="true" @click.stop @change="onDevicePhotos" />
    <!-- 黑胶唱机 · 宽卡 -->
    <template v-if="id === 'music-vinyl-wide'">
      <div class="vtw-stage">
        <span class="vtw-disc" :class="{ spinning: isPlaying }">
          <span class="vtw-grooves" aria-hidden="true"></span>
          <span class="vtw-cover">
            <img v-if="cover" :src="cover" alt="" />
            <i v-else>♪</i>
          </span>
          <span class="vtw-hole" aria-hidden="true"></span>
        </span>
        <span class="vtw-arm" aria-hidden="true"></span>
        <span class="vtw-pivot" aria-hidden="true"></span>
      </div>
      <div class="vtw-info">
        <strong class="vtw-title">{{ track?.name || '还没有在放的歌' }}</strong>
        <span class="vtw-artist">{{ track?.artist || '去音乐里挑一首' }}</span>
        <div v-if="track && config.showLyric !== false" class="vtw-lyric">
          <span v-for="(line, index) in lyricWindow" :key="index" :class="{ on: line.active, soft: line.soft }">{{ line.text }}</span>
        </div>
        <div v-if="config.showProgress !== false && track" class="vtw-progress"><i :style="{ width: progress + '%' }"></i></div>
        <div class="vtw-controls">
          <button type="button" :title="currentMode.label" @click.stop="cycleMode">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 9.5V6a2 2 0 0 1 2-2h7l-2-2M13 6.5V10a2 2 0 0 1-2 2H4l2 2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
          <button type="button" title="上一首" @click.stop="playPrev">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 3.5h1.6v9H4zM12 3.5v9L5.6 8z" fill="currentColor"/></svg>
          </button>
          <button type="button" class="vtw-play" :title="isPlaying ? '暂停' : '播放'" @click.stop="togglePlay">
            <svg v-if="isPlaying" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.4 3.2h2.5v9.6H4.4zM9.1 3.2h2.5v9.6H9.1z" fill="currentColor"/></svg>
            <svg v-else viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2l8 4.8-8 4.8z" fill="currentColor"/></svg>
          </button>
          <button type="button" title="下一首" @click.stop="playNext">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10.4 3.5H12v9h-1.6zM4 3.5l6.4 4.5L4 12.5z" fill="currentColor"/></svg>
          </button>
          <button type="button" :class="{ liked: isFavorite }" title="收藏" @click.stop="fav">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13.2S2.6 9.9 2.6 6.4a2.8 2.8 0 0 1 5.4-1 2.8 2.8 0 0 1 5.4 1c0 3.5-5.4 6.8-5.4 6.8z" :fill="isFavorite ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>
          </button>
        </div>
      </div>
    </template>

    <!-- 复古电视 · 宽卡 -->
    <template v-else-if="id === 'music-tv-wide'">
      <img v-if="cover" class="tv-bg" :src="cover" alt="" />
      <span class="tv-veil" :style="{ '--tv-dim': (Number(config.dim) || 62) / 100 }" aria-hidden="true"></span>
      <div class="tv-body">
        <span class="tv-screen" :class="{ playing: isPlaying }">
          <img v-if="cover" :src="cover" alt="" />
          <i v-else class="tv-empty">▢</i>
          <span class="tv-scan" aria-hidden="true"></span>
          <span class="tv-tag"><i></i>{{ isPlaying ? 'PLAY' : 'STANDBY' }}</span>
        </span>
        <div class="tv-info">
          <strong>{{ track?.name || '还没有在放的歌' }}</strong>
          <span class="tv-artist">{{ track?.artist || '轻触开始播放' }}</span>
          <div v-if="config.showProgress !== false && track" class="tv-progress">
            <i :style="{ width: progress + '%' }"></i>
          </div>
          <div class="tv-times" v-if="track"><span>{{ formatMusicTime(musicState.currentTime) }}</span><span>{{ formatMusicTime(musicState.duration) }}</span></div>
          <div class="tv-controls">
            <button type="button" title="上一首" @click.stop="playPrev">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 3.5h1.6v9H4zM12 3.5v9L5.6 8z" fill="currentColor"/></svg>
            </button>
            <button type="button" class="tv-play" :title="isPlaying ? '暂停' : '播放'" @click.stop="togglePlay">
              <svg v-if="isPlaying" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.4 3.2h2.5v9.6H4.4zM9.1 3.2h2.5v9.6H9.1z" fill="currentColor"/></svg>
              <svg v-else viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2l8 4.8-8 4.8z" fill="currentColor"/></svg>
            </button>
            <button type="button" title="下一首" @click.stop="playNext">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10.4 3.5H12v9h-1.6zM4 3.5l6.4 4.5L4 12.5z" fill="currentColor"/></svg>
            </button>
            <button type="button" :title="currentMode.label" @click.stop="cycleMode">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 9.5V6a2 2 0 0 1 2-2h7l-2-2M13 6.5V10a2 2 0 0 1-2 2H4l2 2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
          </div>
        </div>
      </div>
    </template>

    <!-- 雾面唱片 · 宽卡 -->
    <template v-else-if="id === 'music-mist-wide'">
      <img v-if="cover" class="mm-bg" :src="cover" alt="" :style="{ filter: `blur(${Number(config.blur) || 0}px) saturate(.86) brightness(${Math.max(0.4, (Number(config.dim) || 42) / 100 + 0.42)})`, opacity: 0.92 }" />
      <span class="mm-wash" aria-hidden="true"></span>
      <div class="mm-body">
        <div class="mm-art">
          <span class="mm-plate">
            <span class="mm-disc" :class="{ spinning: isPlaying }">
              <span class="mm-grooves" aria-hidden="true"></span>
              <span class="mm-hole" aria-hidden="true"></span>
            </span>
            <span class="mm-sleeve">
              <img v-if="cover" :src="cover" alt="" />
              <i v-else>♪</i>
            </span>
          </span>
          <small v-if="config.sign" class="mm-sign">{{ config.sign }}</small>
        </div>
        <div class="mm-info">
          <strong class="mm-title">{{ track?.name || '还没有在放的歌' }}</strong>
          <span class="mm-source">{{ config.source || track?.artist || '去音乐里挑一首' }}</span>
          <span v-if="config.showProgress !== false && track" class="mm-track"><i :style="{ width: progress + '%' }"></i></span>
          <div class="mm-controls">
            <button type="button" :title="currentMode.label" @click.stop="cycleMode">
              <svg viewBox="0 0 18 18" aria-hidden="true"><path d="M2.5 6.5h9.8L9.5 3.8M15.5 11.5H5.7l2.8 2.7" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
            <button type="button" title="上一首" @click.stop="playPrev">
              <svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4.6 4v10M13.6 4.4v9.2L5.9 9z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
            <button type="button" class="mm-play" :title="isPlaying ? '暂停' : '播放'" @click.stop="togglePlay">
              <svg v-if="isPlaying" viewBox="0 0 18 18" aria-hidden="true"><path d="M6 4.6v8.8M12 4.6v8.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>
              <svg v-else viewBox="0 0 18 18" aria-hidden="true"><path d="M6.6 4.8l7 4.2-7 4.2z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>
            </button>
            <button type="button" title="下一首" @click.stop="playNext">
              <svg viewBox="0 0 18 18" aria-hidden="true"><path d="M13.4 4v10M4.4 4.4v9.2L12.1 9z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
            <button type="button" :class="{ liked: isFavorite }" title="收藏" @click.stop="fav">
              <svg viewBox="0 0 18 18" aria-hidden="true"><path d="M9 14.4S3.4 11 3.4 7.6a2.9 2.9 0 0 1 5.6-.9 2.9 2.9 0 0 1 5.6.9c0 3.4-5.6 6.8-5.6 6.8z" :fill="isFavorite ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/></svg>
            </button>
          </div>
        </div>
      </div>
    </template>

    <!-- 银胶方卡 -->
    <template v-else-if="id === 'music-vinyl-square'">
      <span class="vsw-spark s1" aria-hidden="true">✦</span>
      <span class="vsw-spark s2" aria-hidden="true">✦</span>
      <span class="vsw-spark s3" aria-hidden="true">✧</span>
      <div class="vsw-disc" :class="{ spinning: isPlaying }">
        <span class="vsw-metal" aria-hidden="true"></span>
        <span class="vsw-art">
          <img v-if="cover" :src="cover" alt="" />
          <i v-else>♪</i>
        </span>
        <span class="vsw-hole" aria-hidden="true"></span>
      </div>
      <span v-if="config.showInfo" class="vsw-name">{{ track?.name || '还没有在放的歌' }}</span>
    </template>

    <!-- 唱片贴纸 -->
    <template v-else-if="id === 'music-disc-square'">
      <span class="dsq-disc" :class="{ spinning: isPlaying }" title="播放 / 暂停" @click.stop="togglePlay">
        <span class="dsq-grooves" aria-hidden="true"></span>
        <span class="dsq-hole" aria-hidden="true"></span>
      </span>
      <span class="dsq-cover">
        <img v-if="cover" :src="cover" alt="" />
        <i v-else>♪</i>
      </span>
      <span v-if="config.showInfo" class="dsq-name">{{ track?.name || '还没有在放的歌' }}</span>
    </template>

    <!-- 打卡墙 · 热力值 -->
    <template v-else-if="id === 'habit-widget'">
      <div class="hb-top">
        <div class="hb-copy">
          <span v-if="config.showTitle !== false" class="hb-kicker">{{ config.title || '坚持' }}</span>
          <strong>{{ habitToday ? '今天已点亮' : '今天还没点亮' }}</strong>
        </div>
        <div class="hb-stats">
          <span><b>{{ habitStreak }}</b>连续</span>
          <span><b>{{ habitRangeTotal }}</b>次</span>
        </div>
      </div>
      <div class="hb-calendar" :style="{ '--hb-weeks': habitWeeks }">
        <div class="hb-weekdays" aria-hidden="true">
          <span v-for="(label, index) in HABIT_WEEKDAYS" :key="index">{{ label }}</span>
        </div>
        <div class="hb-main">
          <div class="hb-months" :style="{ '--hb-weeks': habitWeeks }">
            <span
              v-for="(week, index) in habitCalendar"
              :key="week.key"
              :style="{ gridColumn: index + 1 }"
            >{{ week.label }}</span>
          </div>
          <div class="hb-grid" :style="{ '--hb-weeks': habitWeeks }">
            <span
              v-for="cell in habitCells"
              :key="cell.key"
              class="hb-cell"
              :class="[`lv-${cell.level}`, { on: cell.count, today: cell.today, future: cell.future }]"
              :style="cell.count ? { background: habitTint(cell.level) } : null"
              :title="habitCellTitle(cell)"
            ></span>
          </div>
        </div>
      </div>
      <div class="hb-foot">
        <span>{{ habitWeeks }} 周 · {{ habitRangeTotal }} 天</span>
        <span class="hb-legend">少 <i v-for="level in 5" :key="level" :class="`lv-${level - 1}`" :style="level > 1 ? { background: habitTint(level - 1) } : null"></i> 多</span>
      </div>
    </template>

    <!-- 大字时钟 -->
    <template v-else-if="id === 'clock-note-widget'">
      <span v-if="config.background" class="xw-bg" :style="widgetBackgroundStyle" aria-hidden="true"></span>
      <div class="cn-top">
        <span class="cn-date">{{ dateShort }}<i>{{ weekdayText }}</i></span>
        <span v-if="config.mood" class="cn-mood">{{ config.mood }}</span>
      </div>
      <b class="cn-time">{{ clockText }}</b>
      <span v-if="config.sentence" class="cn-sentence">— {{ config.sentence }}</span>
    </template>

    <!-- 照片小卡 · 轮播 -->
    <template v-else-if="id === 'photo-mini-widget'">
      <div class="pm-card" :style="{ '--pm-frame': config.frame || '#fff' }">
        <span class="pm-shot" @click.stop="pickDevicePhotos(['photo1', 'photo2', 'photo3'], squareCrop('裁剪照片小卡'))">
          <img v-if="slides.length" :key="slideIndex" :src="slides[slideIndex]" alt="" />
          <span v-else class="pm-empty">＋</span>
          <template v-if="config.doodle !== false">
            <svg class="pm-wing left" viewBox="0 0 34 22" aria-hidden="true"><path d="M31 3C24 3 18 6 15 12c5 1 11-2 16-9zM30 11c-6 .4-11 3-14 8 5 .6 10-2.4 14-8z" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/></svg>
            <svg class="pm-wing right" viewBox="0 0 34 22" aria-hidden="true"><path d="M3 3c7 0 13 3 16 9-5 1-11-2-16-9zM4 11c6 .4 11 3 14 8-5 .6-10-2.4-14-8z" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/></svg>
            <span class="pm-note">♪</span>
            <span class="pm-note two">♫</span>
          </template>
        </span>
        <span v-if="config.caption" class="pm-cap">{{ config.caption }}</span>
      </div>
      <span v-if="slides.length > 1" class="pm-dots">
        <i v-for="(src, i) in slides" :key="src + i" :class="{ on: i === slideIndex }"></i>
      </span>
    </template>

    <!-- 三格照片 · 宽卡 -->
    <template v-else-if="id === 'photo-trio-wide'">
      <div class="pt-card" :style="{ '--pt-bg': config.bg || '#fff' }">
        <template v-if="config.doodle !== false">
          <svg class="pt-bow" viewBox="0 0 34 22" aria-hidden="true"><path d="M17 11c-4-6-9-7-12-4s0 9 5 9 5-3 7-5zM17 11c4-6 9-7 12-4s0 9-5 9-5-3-7-5zM17 8v7" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/></svg>
          <span class="pt-notes">♫ ♪</span>
          <span class="pt-spark s1">✧</span>
          <span class="pt-spark s2">✦</span>
        </template>
        <div class="pt-row">
          <figure v-for="(slot, i) in photoSlots" :key="i" class="pt-item" :class="`pt-i${i + 1}`" @click.stop="pickDevicePhotos(['photo' + (i + 1)], portraitCrop('裁剪三格照片'))">
            <span class="pt-shot">
              <img v-if="slot.src" :src="slot.src" alt="" />
              <span v-else class="pt-empty">＋</span>
            </span>
            <figcaption>{{ slot.cap || ' ' }}</figcaption>
          </figure>
        </div>
      </div>
    </template>

    <!-- 日常便条 · 小 -->
    <template v-else-if="id === 'daily-note-mini'">
      <div class="dn-card dn-mini">
        <span v-if="config.background" class="dn-bg" :style="dailyNoteBackgroundStyle" aria-hidden="true"></span>
        <span v-if="config.showConfetti !== false" class="dn-confetti" aria-hidden="true"></span>
        <div class="dn-head">
          <span class="dn-avatar" @click.stop="pickDevicePhotos(['photo'], squareCrop('裁剪日常便条头像', 'circle'))">
            <img v-if="dailyPhoto" :src="dailyPhoto" alt="" />
            <i v-else>✎</i>
            <b class="dn-cam" aria-hidden="true">◉</b>
          </span>
          <span class="dn-tag">·:*¨ {{ config.tag || 'daily' }} ¨*:·</span>
        </div>
        <span class="dn-bubble">
          <svg class="dn-clip" viewBox="0 0 12 20" aria-hidden="true"><path d="M9.4 5.2v8.2a3.1 3.1 0 0 1-6.2 0V4.6a2 2 0 0 1 4 0v8.4a.9.9 0 0 1-1.8 0V6" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>
          <em>{{ stickyFirst || config.note || 'Hug ˚o O ˚' }}</em>
        </span>
      </div>
    </template>

    <!-- 日常便条 · 中 -->
    <template v-else-if="id === 'daily-note-wide'">
      <div class="dn-card dn-wide">
        <span v-if="config.background" class="dn-bg" :style="dailyNoteBackgroundStyle" aria-hidden="true"></span>
        <span v-if="config.showConfetti !== false" class="dn-confetti" aria-hidden="true"></span>
        <div class="dn-side">
          <span class="dn-avatar" @click.stop="pickDevicePhotos(['photo'], squareCrop('裁剪日常便条头像', 'circle'))">
            <img v-if="dailyPhoto" :src="dailyPhoto" alt="" />
            <i v-else>✎</i>
            <b class="dn-cam" aria-hidden="true">◉</b>
          </span>
          <span class="dn-tag">·:*¨ {{ config.tag || 'daily' }} ¨*:·</span>
        </div>
        <div class="dn-notes">
          <span class="dn-bubble">
            <svg class="dn-clip" viewBox="0 0 12 20" aria-hidden="true"><path d="M9.4 5.2v8.2a3.1 3.1 0 0 1-6.2 0V4.6a2 2 0 0 1 4 0v8.4a.9.9 0 0 1-1.8 0V6" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>
            <em>{{ stickyFirst || config.note1 || 'Hug ˚o O ˚ ✧' }}</em>
          </span>
          <span class="dn-bubble wide">
            <svg class="dn-clip" viewBox="0 0 12 20" aria-hidden="true"><path d="M9.4 5.2v8.2a3.1 3.1 0 0 1-6.2 0V4.6a2 2 0 0 1 4 0v8.4a.9.9 0 0 1-1.8 0V6" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>
            <em>{{ stickySecond || config.note2 || 'Stop on a certain days ۰۪۫*' }}</em>
          </span>
        </div>
      </div>
    </template>

    <!-- 日常便条 · 大 -->
    <template v-else-if="id === 'daily-note-large'">
      <div class="dn-card dn-large">
        <span v-if="config.background" class="dn-bg" :style="dailyNoteBackgroundStyle" aria-hidden="true"></span>
        <span v-if="config.showConfetti !== false" class="dn-confetti" aria-hidden="true"></span>
        <div class="dn-clock">
          <span class="dn-star">★</span>
          <span class="dn-clock-copy">
            <small>{{ fullDate }}</small>
            <b>{{ clockText }}</b>
          </span>
          <span class="dn-star">★</span>
        </div>
        <div class="dn-split"><i></i><em>✧˚₊·✩°</em><i></i></div>
        <div class="dn-side">
          <span class="dn-avatar" @click.stop="pickDevicePhotos(['photo'], squareCrop('裁剪日常便条头像', 'circle'))">
            <img v-if="dailyPhoto" :src="dailyPhoto" alt="" />
            <i v-else>✎</i>
            <b class="dn-cam" aria-hidden="true">◉</b>
          </span>
          <span class="dn-tag">·:*¨ daily ¨*:·</span>
        </div>
        <div class="dn-notes">
          <span class="dn-bubble">
            <svg class="dn-clip" viewBox="0 0 12 20" aria-hidden="true"><path d="M9.4 5.2v8.2a3.1 3.1 0 0 1-6.2 0V4.6a2 2 0 0 1 4 0v8.4a.9.9 0 0 1-1.8 0V6" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>
            <em>{{ stickyFirst || config.note1 || 'Hug ˚o O ˚ ✧' }}</em>
          </span>
          <span class="dn-bubble wide">
            <svg class="dn-clip" viewBox="0 0 12 20" aria-hidden="true"><path d="M9.4 5.2v8.2a3.1 3.1 0 0 1-6.2 0V4.6a2 2 0 0 1 4 0v8.4a.9.9 0 0 1-1.8 0V6" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>
            <em>{{ stickySecond || config.note2 || 'Stop on a certain days ۰۪۫*' }}</em>
          </span>
        </div>
      </div>
    </template>

    <!-- 天气 -->
    <template v-else-if="id === 'weather-widget'">
      <div class="wt-card">
        <span v-if="config.background" class="wt-bg" :style="weatherBackgroundStyle" aria-hidden="true"></span>
        <div class="wt-pill">
          <span class="wt-ava" @click.stop="pickDevicePhotos(['avatar1'], squareCrop('裁剪头像', 'circle'))">
            <img v-if="config.avatar1" :src="config.avatar1" alt="" />
            <i v-else>☺</i>
          </span>
          <span class="wt-weather">
            <span class="wt-row">
              <em>{{ weatherState.condition || (weatherState.loading ? '获取中' : '天气') }}</em>
              <b>{{ weatherState.temp == null ? '--' : weatherState.temp + '℃' }}</b>
            </span>
            <small v-if="weatherState.place">{{ weatherState.place }} · 自动定位</small>
            <small v-else>{{ weatherState.error || (weatherState.loading ? '正在获取当前地区天气…' : '自动获取当前地区天气') }}</small>
          </span>
        </div>
        <div class="wt-pill">
          <span class="wt-note">{{ config.note || '사랑해요 ♡' }}</span>
          <span class="wt-ava bottom" @click.stop="pickDevicePhotos(['avatar2'], squareCrop('裁剪头像', 'circle'))">
            <img v-if="config.avatar2" :src="config.avatar2" alt="" />
            <i v-else>☺</i>
          </span>
        </div>
      </div>
    </template>

    <!-- 在一起时间 -->
    <template v-else-if="id === 'days-photo-widget'">
      <div class="dp-card" @click.stop="pickDevicePhotos(['photo'], portraitCrop('裁剪背景照片', 4 / 5))">
        <img v-if="config.photo" :src="config.photo" alt="" :style="{ opacity: widgetOpacityPercent(config.backgroundOpacity, 100) }" />
        <span class="dp-shade" aria-hidden="true"></span>
        <span class="dp-month"><b>{{ coupleMonthNum }}</b><small>{{ config.monthText || coupleMonth }}</small></span>
        <span class="dp-side">
          <em>{{ config.label || '和宝宝♡' }}</em>
          <strong>{{ config.daysText || coupleDays }}</strong>
        </span>
      </div>
    </template>

    <!-- 情侣头像 -->
    <template v-else-if="id === 'couple-avatar-widget'">
      <div class="ca-card" :style="{ '--ca-bg': config.bg || '#f7dede' }">
        <span class="ca-dots" aria-hidden="true"></span>
        <div class="ca-pills">
          <span class="ca-pill light">{{ config.pill1 || 'I love you ♡' }}</span>
          <span class="ca-pill dark">{{ config.pill2 || 'I want you to want me' }}</span>
        </div>
        <div class="ca-people">
          <span class="ca-person">
            <span class="ca-ava" @click.stop="pickDevicePhotos(['avatar1'], squareCrop('裁剪头像', 'circle'))"><img v-if="config.avatar1" :src="config.avatar1" alt="" /><i v-else>♡</i></span>
            <small>{{ config.name1 || 'nana' }}</small>
          </span>
          <span class="ca-heart">♥</span>
          <span class="ca-person">
            <span class="ca-ava" @click.stop="pickDevicePhotos(['avatar2'], squareCrop('裁剪头像', 'circle'))"><img v-if="config.avatar2" :src="config.avatar2" alt="" /><i v-else>♡</i></span>
            <small>{{ config.name2 || 'bobo' }}</small>
          </span>
        </div>
      </div>
    </template>

    <!-- 头像纪念日 -->
    <template v-else-if="id === 'couple-days-widget'">
      <div class="cd-card">
        <span v-if="config.background" class="xw-bg" :style="widgetBackgroundStyle" aria-hidden="true"></span>
        <strong class="cd-days">{{ config.daysText || coupleDays }}<small>天</small></strong>
        <div class="cd-people">
          <span class="cd-ava" @click.stop="pickDevicePhotos(['avatar1'], squareCrop('裁剪头像', 'circle'))"><img v-if="config.avatar1" :src="config.avatar1" alt="" /><i v-else>☺</i></span>
          <span class="cd-ava" @click.stop="pickDevicePhotos(['avatar2'], squareCrop('裁剪头像', 'circle'))"><img v-if="config.avatar2" :src="config.avatar2" alt="" /><i v-else>☺</i></span>
        </div>
        <span class="cd-cap">{{ config.caption || 'with puppy ♡' }}</span>
        <small class="cd-date">{{ config.dateText || coupleDate }}</small>
      </div>
    </template>

    <!-- 雾面飘雪 -->
    <template v-else-if="id === 'couple-snow-widget'">
      <div class="cs-card">
        <img v-if="config.photo" class="cs-photo" :src="config.photo" alt="" :style="{ opacity: widgetOpacityPercent(config.backgroundOpacity, 80) }" />
        <div v-if="config.snow !== false" class="cs-snow" aria-hidden="true">
          <i v-for="n in 18" :key="n" :style="snowFlake(n)"></i>
        </div>
        <div class="cs-people">
          <span class="cs-ava" @click.stop="pickDevicePhotos(['avatar1'], squareCrop('裁剪头像', 'circle'))"><img v-if="config.avatar1" :src="config.avatar1" alt="" /><i v-else>☺</i></span>
          <span class="cs-ava" @click.stop="pickDevicePhotos(['avatar2'], squareCrop('裁剪头像', 'circle'))"><img v-if="config.avatar2" :src="config.avatar2" alt="" /><i v-else>☺</i></span>
        </div>
        <span class="cs-cap">{{ config.caption || '和宝宝在一起' }}</span>
        <strong class="cs-days">{{ config.daysText || coupleDays }}<small>天</small></strong>
      </div>
    </template>

    <!-- 情侣相册 -->
    <template v-else-if="id === 'couple-album-widget'">
      <div class="cab-card">
        <span class="cab-dots" aria-hidden="true"></span>
        <svg class="cab-wing left" viewBox="0 0 40 26" aria-hidden="true"><path d="M35 4c-8 0-15 4-18 12 6 1 13-3 18-12zM34 14c-7 .5-13 3.5-16 9 6 .8 12-2.6 16-9z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>
        <svg class="cab-wing right" viewBox="0 0 40 26" aria-hidden="true"><path d="M5 4c8 0 15 4 18 12-6 1-13-3-18-12zM6 14c7 .5 13 3.5 16 9-6 .8-12-2.6-16-9z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>
        <div class="cab-pages">
          <span class="cab-page" @click.stop="pickDevicePhotos(['photo1'], portraitCrop('裁剪相册照片', 3 / 4))">
            <img v-if="config.photo1" :src="config.photo1" alt="" />
            <i v-else>＋</i>
          </span>
          <span class="cab-spiral" aria-hidden="true"></span>
          <span class="cab-page" @click.stop="pickDevicePhotos(['photo2'], portraitCrop('裁剪相册照片', 3 / 4))">
            <img v-if="config.photo2" :src="config.photo2" alt="" />
            <i v-else>＋</i>
          </span>
        </div>
        <span class="cab-cap">{{ config.caption || 'love you ...' }}</span>
        <strong class="cab-days">{{ config.daysText || coupleDays }} <small>day</small></strong>
      </div>
    </template>

    <!-- 记账概览 -->
    <template v-else-if="id === 'ledger-widget'">
      <div class="lg-head"><strong>{{ config.title || '本月支出' }}</strong><small>{{ ledgerMonth }}</small></div>
      <b class="lg-amount"><i>¥</i>{{ ledger.expense.toFixed(2) }}</b>
      <template v-if="config.style === 'ring'">
        <span class="lg-ring" :style="{ background: `conic-gradient(var(--xw-accent) ${ledgerPercent}%, var(--theme-soft) 0)` }">
          <span class="lg-ring-inner">{{ Math.round(ledgerPercent) }}%</span>
        </span>
        <span class="lg-foot"><em>预算 ¥{{ ledger.budget.toFixed(0) }}</em><em>收入 ¥{{ ledger.income.toFixed(0) }}</em></span>
      </template>
      <template v-else-if="config.style === 'minimal'">
        <span class="lg-foot"><em>收入 ¥{{ ledger.income.toFixed(2) }}</em><em>预算 ¥{{ ledger.budget.toFixed(0) }}</em></span>
      </template>
      <template v-else>
        <span class="lg-track"><i :style="{ width: ledgerPercent + '%' }"></i></span>
        <span class="lg-foot"><em>{{ ledger.budget > 0 ? `预算剩余 ¥${Math.max(0, ledger.budget - ledger.expense).toFixed(0)}` : '还没有设置预算' }}</em><em>收入 ¥{{ ledger.income.toFixed(0) }}</em></span>
      </template>
    </template>

    <!-- 简约时钟 · 小 -->
    <template v-else-if="id === 'clock-mini-widget'">
      <div class="ckx ckx-mini" :style="{ background: config.bg || '#fff', color: config.accent || '#171717' }">
        <span v-if="config.background" class="ckx-bg" :style="widgetBackgroundStyle" aria-hidden="true"></span>
        <div v-if="config.showClock !== false" class="ckx-face">
          <i v-for="n in 12" :key="n" class="ckx-tick" :style="{ transform: `rotate(${n * 30}deg)` }"></i>
          <span class="ckx-hand h" :style="{ transform: `rotate(${clockAngles.hour}deg)` }"></span>
          <span class="ckx-hand m" :style="{ transform: `rotate(${clockAngles.minute}deg)` }"></span>
          <span class="ckx-hand s" :style="{ transform: `rotate(${clockAngles.second}deg)` }"></span>
          <b class="ckx-pin"></b>
        </div>
        <strong class="ckx-time">{{ clockSecondsText }}</strong>
        <div class="ckx-meta"><span>{{ fullDate }}</span><i aria-hidden="true"></i><span>{{ weekdayCn }}</span></div>
      </div>
    </template>

    <!-- 简约时钟日历 · 中 -->
    <template v-else-if="id === 'clock-calendar-wide'">
      <div class="ckx ckx-wide" :style="{ background: config.bg || '#fff', color: config.accent || '#171717' }">
        <span v-if="config.background" class="ckx-bg" :style="widgetBackgroundStyle" aria-hidden="true"></span>
        <div v-if="config.showClock !== false" class="ckx-face">
          <i v-for="n in 12" :key="n" class="ckx-tick" :style="{ transform: `rotate(${n * 30}deg)` }"></i>
          <span class="ckx-hand h" :style="{ transform: `rotate(${clockAngles.hour}deg)` }"></span>
          <span class="ckx-hand m" :style="{ transform: `rotate(${clockAngles.minute}deg)` }"></span>
          <span class="ckx-hand s" :style="{ transform: `rotate(${clockAngles.second}deg)` }"></span>
          <b class="ckx-pin"></b>
        </div>
        <div class="ckx-body">
          <strong class="ckx-time">{{ clockSecondsText }}</strong>
          <div class="ckx-meta"><span>{{ fullDate }}</span><span>{{ weekdayCn }}</span></div>
          <div v-if="showWeekStrip" class="ckx-week">
            <span v-for="d in weekStrip" :key="d.key" :class="{ on: d.today }">{{ d.day }}</span>
          </div>
        </div>
      </div>
    </template>

    <!-- 简约时钟日历 · 大 -->
    <template v-else-if="id === 'clock-calendar-large'">
      <div class="ckx ckx-large" :style="{ background: config.bg || '#fff', color: config.accent || '#171717' }">
        <span v-if="config.background" class="ckx-bg" :style="widgetBackgroundStyle" aria-hidden="true"></span>
        <div v-if="config.showClock !== false" class="ckx-face">
          <i v-for="n in 12" :key="n" class="ckx-tick" :style="{ transform: `rotate(${n * 30}deg)` }"></i>
          <span class="ckx-hand h" :style="{ transform: `rotate(${clockAngles.hour}deg)` }"></span>
          <span class="ckx-hand m" :style="{ transform: `rotate(${clockAngles.minute}deg)` }"></span>
          <span class="ckx-hand s" :style="{ transform: `rotate(${clockAngles.second}deg)` }"></span>
          <b class="ckx-pin"></b>
        </div>
        <strong class="ckx-time">{{ clockSecondsText }}</strong>
        <div class="ckx-meta"><span>{{ fullDate }}</span><span>{{ weekdayCn }}</span></div>
        <div v-if="showWeekStrip" class="ckx-week">
          <span v-for="d in weekStrip" :key="d.key" :class="{ on: d.today }">{{ d.day }}</span>
        </div>
      </div>
    </template>

    <!-- 备忘便签 · 小 -->
    <template v-else-if="id === 'memo-mini-widget'">
      <div class="mmx mmx-mini" :style="{ color: config.accent || '#1b1b1b' }">
        <span v-if="config.background" class="mmx-bg" :style="memoBackgroundStyle" aria-hidden="true"></span>
        <div class="mmx-head">
          <span v-if="config.showPhoto !== false" class="mmx-photo" @click.stop="pickDevicePhotos(['photo'], squareCrop('裁剪便签照片'))">
            <img v-if="memoPhoto" :src="memoPhoto" alt="" />
            <i v-else>＋</i>
          </span>
          <div class="mmx-date"><b>{{ config.day || '12' }}</b><small>{{ config.year || '2026' }} /</small></div>
          <b class="mmx-num">{{ config.month || '11' }}</b>
        </div>
        <div class="mmx-list">
          <span v-for="(line, i) in memoLines.slice(0, 2)" :key="i" class="mmx-line"><em>·{{ line }}</em></span>
        </div>
      </div>
    </template>

    <!-- 备忘便签 · 中 -->
    <template v-else-if="id === 'memo-wide-widget'">
      <div class="mmx mmx-wide" :style="{ color: config.accent || '#1b1b1b' }">
        <span v-if="config.background" class="mmx-bg" :style="memoBackgroundStyle" aria-hidden="true"></span>
        <div class="mmx-side">
          <span v-if="config.showPhoto !== false" class="mmx-photo" @click.stop="pickDevicePhotos(['photo'], squareCrop('裁剪便签照片'))">
            <img v-if="memoPhoto" :src="memoPhoto" alt="" />
            <i v-else>＋</i>
          </span>
          <div class="mmx-date"><b>{{ config.day || '12' }}</b><small>{{ config.year || '2026' }} /</small></div>
          <b class="mmx-num">{{ config.month || '11' }}</b>
        </div>
        <div class="mmx-list">
          <span v-for="(line, i) in memoLines.slice(0, 4)" :key="i" class="mmx-line"><em>·{{ line }}</em></span>
        </div>
      </div>
    </template>

    <!-- ins 相片日历 -->
    <template v-else-if="id === 'photo-calendar-widget'">
      <div class="pcx" @click.stop="pickDevicePhotos(['photo1', 'photo2', 'photo3'], portraitCrop('裁剪照片', 3 / 4))">
        <div class="pcx-top">
          <span class="pcx-pill">← {{ config.leftLabel || 'Return' }}</span>
          <span v-if="config.showHeart !== false" class="pcx-pill heart">♡</span>
        </div>
        <span class="pcx-cap">{{ config.caption || '百事都可愛，日子像旋轉木馬' }}</span>
        <div class="pcx-row">
          <span v-for="(slot, i) in photoSlots" :key="i" class="pcx-shot"
                @click.stop="pickDevicePhotos(['photo' + (i + 1)], portraitCrop('裁剪照片', 3 / 4))">
            <img v-if="slot.src" :src="slot.src" alt="" />
            <i v-else>＋</i>
          </span>
        </div>
      </div>
    </template>

    <!-- 简约日记便签 -->
    <template v-else-if="id === 'diary-note-widget'">
      <div class="dyx" :style="{ background: config.bg || '#fff', color: config.accent || '#171717' }">
        <div class="dyx-top">
          <b>{{ diaryDate }}</b>
          <span v-if="config.showIcon !== false" class="dyx-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="3.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M3.5 9.6h17M8 3.4v3M16 3.4v3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>
          </span>
        </div>
        <p class="dyx-text">{{ config.text || 'The family\nis more important\nthan the dream' }}</p>
      </div>
    </template>

    <!-- ins 灰暴力熊周历 -->
    <template v-else-if="id === 'week-avatar-widget'">
      <div class="wkx wkx-avatar" :style="{ background: config.bg || '#fff', color: config.accent || '#171717' }">
        <div class="wkx-top">
          <span class="wkx-ava" @click.stop="pickDevicePhotos(['avatar1'], squareCrop('裁剪头像', 'circle'))">
            <img v-if="config.avatar1 || albumPhotos[0]?.src" :src="config.avatar1 || albumPhotos[0]?.src" alt="" />
            <i v-else>☺</i>
          </span>
          <div class="wkx-copy">
            <div v-if="config.showWeather !== false" class="wkx-weather">
              <em>{{ weatherLabel }}</em>
              <b>{{ weatherTemp }}</b>
            </div>
            <span class="wkx-note">{{ config.note || '「데이트 with Martin」♡' }}</span>
          </div>
          <span v-if="config.showTime !== false" class="wkx-clock">
            <b>{{ timeHM }}</b>
            <i aria-hidden="true">
              <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.4" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M12 7.6V12l3 1.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
            </i>
          </span>
        </div>
        <div class="wkx-week">
          <span v-for="cell in weekCells" :key="cell.key" class="wkx-day" :class="{ on: cell.today }">
            <i v-if="cell.today" class="wkx-heart" aria-hidden="true">♡</i>
            <b>{{ cell.index }}</b>
            <small>{{ cell.label }}</small>
          </span>
        </div>
      </div>
    </template>

    <!-- ins 周历 -->
    <template v-else-if="id === 'week-strip-widget'">
      <div class="wkx wkx-strip" :style="{ background: config.bg || '#fff', color: config.accent || '#171717' }">
        <div class="wks-body">
          <span class="wks-ava" @click.stop="pickDevicePhotos(['avatar1'], squareCrop('裁剪头像', 'circle'))">
            <img v-if="config.avatar1 || albumPhotos[0]?.src" :src="config.avatar1 || albumPhotos[0]?.src" alt="" />
            <i v-else>☺</i>
          </span>
          <div class="wks-copy">
            <span class="wks-line1">{{ config.line1 || '☆ ʺˑˑ許願你一直在 ‖· 0:10_。' }}</span>
            <span class="wks-line2">{{ config.line2 || 'Negative out, positive in.' }}</span>
          </div>
        </div>
        <div class="wks-week">
          <span v-for="cell in weekLetters" :key="cell.key" :class="{ on: cell.today }">{{ cell.label }}</span>
        </div>
      </div>
    </template>

    <!-- ins 照片半月历 -->
    <template v-else-if="id === 'photo-halfmonth-widget'">
      <div class="phx" :style="{ background: config.bg || '#fff', color: config.accent || '#171717' }">
        <div class="phx-head">
          <span class="phx-photo a" @click.stop="pickDevicePhotos(['photo1'], squareCrop('裁剪照片'))">
            <img v-if="photoSlots[0]?.src" :src="photoSlots[0].src" alt="" />
            <i v-else>＋</i>
          </span>
          <div class="phx-time">
            <strong>{{ clockSecondsText }}</strong>
            <span class="phx-date"><b>{{ slashDate }}</b><small>{{ weekdayEn }}</small></span>
          </div>
        </div>
        <span class="phx-orn">♡₊˚+₊♡˚*:･ﾟ✧♡+₊♡♡✧˖°</span>
        <div class="phx-grid">
          <span v-for="cell in halfMonthCells" :key="cell.key" :class="{ on: cell.today }">
            <b>{{ cell.day }}</b>
            <small>{{ cell.label }}</small>
          </span>
        </div>
        <span class="phx-photo b" @click.stop="pickDevicePhotos(['photo2'], squareCrop('裁剪照片'))">
          <img v-if="photoSlots[1]?.src" :src="photoSlots[1].src" alt="" />
          <i v-else>＋</i>
        </span>
      </div>
    </template>

    <!-- 清新时间面板 -->
    <template v-else-if="id === 'time-panel-widget'">
      <div class="tpx" :style="{ color: config.accent || '#fff' }" @click.stop="pickDevicePhotos(['background'], wideCrop('裁剪背景图片', 2))">
        <span class="tpx-bg" :style="panelBgStyle" aria-hidden="true"></span>
        <span class="tpx-veil" :style="{ background: `rgba(255,255,255,${(panelDim / 230).toFixed(3)})` }" aria-hidden="true"></span>
        <div class="tpx-copy">
          <span>{{ config.line1 || '⋆｡°✩ 오늘 하루도 행복하세요 ✩°｡⋆' }}</span>
          <span>{{ config.line2 || '⋆｡°✩ 안녕하세요 ♡⋆' }}</span>
        </div>
        <div class="tpx-row">
          <template v-if="config.showWeather !== false">
            <span class="tpx-w">{{ weatherLabel }}</span>
            <span class="tpx-w">{{ weatherTempC }}</span>
          </template>
          <span class="tpx-time">{{ timeHM }}</span>
          <span>{{ panelDate }}</span>
          <span>{{ weekdayCn }}</span>
        </div>
      </div>
    </template>

    <!-- ins 简约时间天气 -->
    <template v-else-if="id === 'minimal-weather-time-widget'">
      <div class="mwx" :style="{ color: config.accent || '#fff' }" @click.stop="pickDevicePhotos(['background'], wideCrop('裁剪背景图片', 2))">
        <span class="mwx-bg" :style="panelBgStyle" aria-hidden="true"></span>
        <span class="mwx-veil" :style="{ background: `rgba(18,20,24,${(panelDim / 170).toFixed(3)})` }" aria-hidden="true"></span>
        <div class="mwx-top">
          <em>{{ weekdayEn }}</em>
          <b v-if="config.showWeather !== false">{{ weatherTemp }}</b>
        </div>
        <strong class="mwx-time">{{ clockSecondsText }}</strong>
        <div class="mwx-bottom">
          <span v-if="config.showWeather !== false" class="mwx-weather">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.2 17.4h9.4a3.6 3.6 0 0 0 .2-7.2 5 5 0 0 0-9.6-1.1 3.9 3.9 0 0 0 0 8.3Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>
            <em>{{ weatherLabel }}</em>
          </span>
          <span class="mwx-date">{{ monthEn }} {{ dayPadded }}</span>
        </div>
      </div>
    </template>
  </section>

  <Teleport to="body">
    <div v-if="photoSourceOpen" class="extra-photo-picker-layer" @click.self="closePhotoSource">
      <section class="extra-photo-picker-card" role="dialog" aria-modal="true" aria-label="选择照片来源">
        <header>
          <div><span>PHOTO SOURCE</span><strong>选择照片来源</strong></div>
          <button type="button" aria-label="关闭" @click="closePhotoSource">×</button>
        </header>
        <template v-if="!photoSourceAlbumOpen">
          <p class="extra-photo-picker-note">
            {{ pendingTargets.length > 1 ? `最多选择 ${pendingTargets.length} 张照片，按顺序应用` : '从照片 APP 中选择，或直接从系统相册上传' }}
          </p>
          <div class="extra-photo-source-actions">
            <button type="button" class="primary" @click="showPhotoAppPicker">从照片 APP 选择</button>
            <button type="button" @click="openSystemPhotoPicker">从系统相册上传</button>
          </div>
        </template>
        <template v-else>
          <div class="extra-photo-album-tools">
            <button type="button" @click="photoSourceAlbumOpen = false">返回</button>
            <button type="button" @click="openSystemPhotoPicker">系统相册上传</button>
            <span>{{ photoSourceSelected.length }} / {{ pendingTargets.length }}</span>
          </div>
          <p v-if="photoSourceNotice" class="extra-photo-picker-notice">{{ photoSourceNotice }}</p>
          <div v-if="photoSourceLoading" class="extra-photo-picker-empty">正在读取照片 APP…</div>
          <div v-else-if="photoSourcePhotos.length" class="extra-photo-picker-grid">
            <button
              v-for="photo in photoSourcePhotos"
              :key="photo.id"
              type="button"
              class="extra-photo-picker-item"
              :class="{ selected: photoSourceSelected.includes(String(photo.id)) }"
              :aria-pressed="photoSourceSelected.includes(String(photo.id))"
              @click="togglePhotoSourcePhoto(photo)"
            >
              <img :src="photo.src" alt="" />
              <span>{{ photoSourceSelected.includes(String(photo.id)) ? '✓' : '' }}</span>
            </button>
          </div>
          <div v-else class="extra-photo-picker-empty">照片 APP 里还没有照片，可以从系统相册上传。</div>
          <footer class="extra-photo-picker-actions">
            <button type="button" @click="closePhotoSource">取消</button>
            <button type="button" class="primary" :disabled="!photoSourceSelected.length" @click="applyPhotoAppSelection">使用所选照片</button>
          </footer>
        </template>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.extra-widget{position:relative;box-sizing:border-box;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden;border-radius:var(--widget-radius,20px);color:var(--theme-text);cursor:pointer;container-type:size;text-align:left;font-family:inherit;-webkit-tap-highlight-color:transparent}
.xw-file{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;left:-9999px}
.extra-widget.is-static{cursor:default}
.extra-widget button{font-family:inherit}
.xw-bg{position:absolute;inset:0;z-index:0;background-size:cover;background-position:center;background-repeat:no-repeat;pointer-events:none}
.extra-photo-picker-layer{position:fixed;inset:0;z-index:470;box-sizing:border-box;width:100%;height:100dvh;max-height:100dvh;display:grid;place-items:center;padding:max(8px,env(safe-area-inset-top)) 8px max(8px,env(safe-area-inset-bottom));overflow:hidden;background:rgba(var(--theme-overlay-rgb),.42);-webkit-backdrop-filter:blur(7px);backdrop-filter:blur(7px)}
.extra-photo-picker-card{box-sizing:border-box;width:min(420px,100%);max-height:calc(100dvh - 16px);display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid var(--theme-border-soft);border-radius:18px;background:var(--theme-surface);color:var(--theme-text);overflow:hidden;box-shadow:0 24px 58px rgba(var(--theme-overlay-rgb),.28)}
.extra-photo-picker-card>header{flex:none;display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.extra-photo-picker-card>header>div{display:flex;flex-direction:column;gap:2px}
.extra-photo-picker-card>header span{color:var(--theme-muted);font-size:8px;letter-spacing:.14em}
.extra-photo-picker-card>header strong{color:var(--theme-text-strong);font-size:14px}
.extra-photo-picker-card>header button{flex:none;width:32px;height:32px;padding:0!important;border:0!important;border-radius:0!important;background:transparent!important;box-shadow:none!important;color:var(--theme-muted);font-size:21px;line-height:1;cursor:pointer}
.extra-photo-picker-note{margin:0;color:var(--theme-muted);font-size:9.5px;line-height:1.6}
.extra-photo-source-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.extra-photo-source-actions button,.extra-photo-album-tools button,.extra-photo-picker-actions button{min-height:38px;padding:0 12px!important;border:1px solid var(--theme-border-soft)!important;border-radius:10px!important;background:var(--theme-soft)!important;box-shadow:none!important;color:var(--theme-text);font:inherit;font-size:9.5px;font-weight:750;cursor:pointer}
.extra-photo-source-actions button.primary,.extra-photo-picker-actions button.primary{border-color:var(--theme-primary)!important;background:var(--theme-primary)!important;color:var(--theme-inverse)}
.extra-photo-album-tools{flex:none;display:flex;align-items:center;gap:7px}
.extra-photo-album-tools button{min-height:30px;padding:0 9px!important;font-size:8.5px}
.extra-photo-album-tools span{margin-left:auto;color:var(--theme-muted);font-size:9px}
.extra-photo-picker-notice{margin:0;color:var(--theme-accent-warm);font-size:9px;line-height:1.5}
.extra-photo-picker-empty{flex:1;min-height:90px;display:grid;place-items:center;padding:18px;border:1px dashed var(--theme-border);border-radius:12px;color:var(--theme-muted);font-size:9.5px;text-align:center}
.extra-photo-picker-grid{flex:1;min-height:0;overflow-y:auto;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-content:start;gap:8px;padding:2px 2px 4px}
.extra-photo-picker-item{position:relative;aspect-ratio:1;min-width:0;padding:0!important;overflow:hidden;border:2px solid transparent!important;border-radius:12px!important;background:var(--theme-soft)!important;box-shadow:none!important;cursor:pointer}
.extra-photo-picker-item.selected{border-color:var(--theme-primary)!important}
.extra-photo-picker-item img{width:100%;height:100%;display:block;object-fit:cover}
.extra-photo-picker-item span{position:absolute;top:5px;right:5px;width:22px;height:22px;display:grid;place-items:center;border:1px solid rgba(255,255,255,.75);border-radius:50%;background:rgba(0,0,0,.35);color:#fff;font-size:11px;font-weight:800}
.extra-photo-picker-item.selected span{border-color:var(--theme-primary);background:var(--theme-primary);color:var(--theme-inverse)}
.extra-photo-picker-actions{flex:none;display:flex;justify-content:flex-end;gap:8px}
.extra-photo-picker-actions button{flex:1}
.extra-photo-picker-actions button:disabled{opacity:.45;cursor:not-allowed}

/* ============ 黑胶唱机 ============ */
.xw-music-vinyl-wide{display:grid;grid-template-columns:minmax(0,37%) minmax(0,1fr);align-items:center;gap:clamp(6px,3cqw,14px);padding:clamp(7px,3.4cqw,15px);background:var(--xw-bg);border:1px solid rgba(160,140,115,.16);box-shadow:0 16px 36px -30px rgba(90,70,50,.65)}
.vtw-stage{position:relative;display:grid;place-items:center;height:100%;min-height:0}
.vtw-disc{position:relative;width:min(34cqw,88cqh);aspect-ratio:1;border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 42% 34%,#3a3a3a,#131313 58%,#232323 100%);box-shadow:0 8px 20px -10px rgba(0,0,0,.65),inset 0 0 0 1px rgba(255,255,255,.08)}
.vtw-disc.spinning{animation:xw-spin 9s linear infinite}
.vtw-grooves{position:absolute;inset:0;border-radius:inherit;background:repeating-radial-gradient(circle at 50% 50%,rgba(255,255,255,.075) 0 1px,transparent 1px 4px);pointer-events:none}
.vtw-cover{position:relative;width:47%;aspect-ratio:1;border-radius:50%;display:grid;place-items:center;overflow:hidden;background:#2b2b2b;color:rgba(255,255,255,.7);font-size:clamp(13px,5cqw,20px);font-style:normal;box-shadow:inset 0 0 0 2px rgba(255,255,255,.14)}
.vtw-cover img{width:100%;height:100%;object-fit:cover;display:block}
.vtw-cover i{font-style:normal}
.vtw-hole{position:absolute;width:6%;aspect-ratio:1;border-radius:50%;background:var(--xw-bg);box-shadow:0 0 0 1px rgba(0,0,0,.35)}
.vtw-arm{position:absolute;top:3%;right:1%;width:38%;height:2px;border-radius:2px;background:linear-gradient(90deg,color-mix(in srgb,var(--xw-accent) 45%,#fff),var(--xw-accent));transform-origin:100% 50%;transform:rotate(122deg);opacity:.55}
.vtw-pivot{position:absolute;top:0;right:0;width:8%;aspect-ratio:1;border-radius:50%;background:var(--xw-accent);opacity:.7}
.vtw-info{min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;text-align:center}
.vtw-title{max-width:100%;overflow:hidden;font-size:clamp(11px,min(5.4cqw,9.6cqh),21px);font-weight:800;letter-spacing:.01em;line-height:1.2;color:#2b2823;text-overflow:ellipsis;white-space:nowrap}
.vtw-artist{max-width:100%;overflow:hidden;color:#8d8479;font-size:clamp(7px,min(3.2cqw,5cqh),10px);text-overflow:ellipsis;white-space:nowrap}
.vtw-lyric{display:flex;flex-direction:column;gap:1px;margin-top:clamp(2px,1.2cqh,6px);width:100%;min-height:0}
.vtw-lyric span{overflow:hidden;color:#b0a89c;font-size:clamp(7px,min(3.1cqw,4.4cqh),9.5px);line-height:1.45;text-overflow:ellipsis;white-space:nowrap}
.vtw-lyric span.on{color:#3a352e;font-weight:700}
.vtw-lyric span.soft{opacity:.6}
.vtw-progress{width:76%;height:2px;margin-top:clamp(2px,1cqh,5px);border-radius:99px;background:rgba(120,105,90,.18);overflow:hidden}
.vtw-progress i{display:block;height:100%;border-radius:inherit;background:var(--xw-accent);opacity:.75}
.vtw-controls{display:flex;align-items:center;justify-content:center;gap:clamp(4px,2.4cqw,12px);margin-top:clamp(3px,1.4cqh,8px)}
.vtw-controls button{width:clamp(15px,min(5.4cqw,17cqh),22px);height:clamp(15px,min(5.4cqw,17cqh),22px);display:grid;place-items:center;padding:0;border:0;background:none;color:#4a443c;cursor:pointer;transition:transform .16s ease,color .16s ease}
.vtw-controls button:hover{color:var(--xw-accent);transform:translateY(-1px)}
.vtw-controls button.liked{color:#d8546a}
.vtw-controls svg{width:100%;height:100%;display:block}
.vtw-controls .vtw-play{width:clamp(22px,min(7.6cqw,23cqh),32px);height:clamp(22px,min(7.6cqw,23cqh),32px);border-radius:50%;background:var(--xw-accent);color:#fff;box-shadow:0 5px 12px -6px rgba(0,0,0,.5)}
.vtw-controls .vtw-play:hover{transform:scale(1.04);color:#fff}
.vtw-controls .vtw-play svg{width:52%;height:52%}

/* ============ 复古电视 ============ */
.xw-music-tv-wide{display:flex;align-items:center;padding:clamp(8px,3.6cqw,15px);background:#101114;border:1px solid rgba(255,255,255,.08)}
.tv-bg{position:absolute;inset:-14%;width:128%;height:128%;object-fit:cover;filter:blur(16px) saturate(1.15);transform:scale(1.06);opacity:.9}
.tv-veil{position:absolute;inset:0;background:linear-gradient(115deg,rgba(6,8,12,calc(var(--tv-dim) * .92)),rgba(8,10,14,calc(var(--tv-dim) * .62)) 52%,rgba(6,8,12,calc(var(--tv-dim) * .9)))}
.tv-body{position:relative;width:100%;display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:clamp(7px,3.2cqw,15px);height:100%}
.tv-screen{position:relative;display:grid;place-items:center;height:100%;max-height:100%;width:auto;aspect-ratio:1;border-radius:16%;overflow:hidden;background:rgba(255,255,255,.05);box-shadow:inset 0 0 0 1px rgba(255,255,255,.1),0 10px 24px -16px #000;justify-self:start}
.tv-screen img{width:100%;height:100%;object-fit:cover;display:block;filter:brightness(.82) saturate(.95)}
.tv-screen.playing img{filter:brightness(.95) saturate(1.05)}
.tv-empty{color:rgba(255,255,255,.5);font-style:normal;font-size:clamp(14px,6cqw,22px)}
.tv-scan{position:absolute;inset:0;background:repeating-linear-gradient(to bottom,rgba(255,255,255,.055) 0 1px,transparent 1px 3px);mix-blend-mode:screen;opacity:.65}
.tv-tag{position:absolute;left:6%;bottom:6%;display:inline-flex;align-items:center;gap:3px;padding:2px 5px;border-radius:5px;background:rgba(0,0,0,.42);color:rgba(255,255,255,.82);font-size:clamp(5px,2.2cqw,7px);letter-spacing:.14em}
.tv-tag i{width:4px;height:4px;border-radius:50%;background:var(--xw-accent);box-shadow:0 0 5px var(--xw-accent)}
.tv-info{position:relative;min-width:0;display:flex;flex-direction:column;gap:2px;color:#f3f4f7}
.tv-info strong{overflow:hidden;font-size:clamp(10px,4.6cqw,18px);font-weight:700;line-height:1.25;letter-spacing:.01em;text-shadow:0 2px 10px rgba(0,0,0,.45);text-overflow:ellipsis;white-space:nowrap}
.tv-artist{overflow:hidden;color:rgba(255,255,255,.6);font-size:clamp(6px,3cqw,9px);text-overflow:ellipsis;white-space:nowrap}
.tv-progress{margin-top:clamp(2px,1.4cqh,7px);height:3px;border-radius:99px;background:rgba(255,255,255,.16);overflow:hidden}
.tv-progress i{display:block;height:100%;border-radius:inherit;background:var(--xw-accent);box-shadow:0 0 8px var(--xw-accent)}
.tv-times{display:flex;justify-content:space-between;margin-top:1px;color:rgba(255,255,255,.45);font-size:clamp(5px,2.4cqw,7px);font-variant-numeric:tabular-nums}
.tv-controls{display:flex;align-items:center;gap:clamp(5px,2.6cqw,13px);margin-top:clamp(2px,1.2cqh,6px)}
.tv-controls button{width:clamp(15px,5.2cqw,21px);height:clamp(15px,5.2cqw,21px);display:grid;place-items:center;padding:0;border:0;background:none;color:rgba(255,255,255,.72);cursor:pointer;transition:color .16s ease}
.tv-controls button:hover{color:#fff}
.tv-controls svg{width:100%;height:100%}
.tv-controls .tv-play{width:clamp(23px,7.4cqw,31px);height:clamp(23px,7.4cqw,31px);border-radius:50%;background:rgba(255,255,255,.94);color:#14161b}
.tv-controls .tv-play svg{width:48%;height:48%}

/* ============ 银胶方卡 ============ */
.xw-music-vinyl-square{display:flex;align-items:center;justify-content:center;background-color:var(--xw-bg);background-image:radial-gradient(rgba(120,110,95,.18) 1px,transparent 1px);background-size:9px 9px;border:1px solid rgba(150,140,125,.14)}
.vsw-disc{position:relative;width:min(76cqw,84cqh);aspect-ratio:1;border-radius:50%;display:grid;place-items:center;background:conic-gradient(from 200deg,#d7d7d7,#fbfbfb 12%,#b9b9b9 27%,#f4f4f4 41%,#c6c6c6 58%,#ffffff 72%,#c2c2c2 86%,#e6e6e6 100%);box-shadow:0 14px 26px -16px rgba(80,70,60,.55),inset 0 0 0 1px rgba(255,255,255,.7)}
.has-name .vsw-disc{margin-bottom:9%}
.vsw-disc.spinning{animation:xw-spin 12s linear infinite}
.vsw-metal{position:absolute;inset:0;border-radius:inherit;background:repeating-radial-gradient(circle at 50% 50%,rgba(120,120,120,.12) 0 1px,transparent 1px 5px);pointer-events:none}
.vsw-art{position:relative;width:56%;aspect-ratio:1;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:#e9e7e1;color:#a29b8d;font-size:clamp(12px,6cqw,20px);box-shadow:0 0 0 3px rgba(255,255,255,.55),0 8px 18px -10px rgba(60,50,40,.5)}
.vsw-art img{width:100%;height:100%;object-fit:cover;display:block}
.vsw-art i{font-style:normal}
.vsw-hole{position:absolute;width:4.5%;aspect-ratio:1;border-radius:50%;background:#f4f2ec;box-shadow:inset 0 0 0 1px rgba(0,0,0,.18)}
.vsw-spark{position:absolute;color:#8f887c;opacity:.55;font-size:clamp(5px,3cqw,9px);line-height:1}
.vsw-spark.s1{top:11%;left:13%}
.vsw-spark.s2{top:22%;right:10%;font-size:clamp(4px,2.4cqw,7px)}
.vsw-spark.s3{bottom:15%;left:9%;font-size:clamp(5px,2.8cqw,8px)}
.vsw-name{position:absolute;left:8%;right:8%;bottom:6%;overflow:hidden;color:#5c564c;font-size:clamp(7px,3.8cqw,10px);text-align:center;text-overflow:ellipsis;white-space:nowrap}

/* ============ 唱片贴纸 ============ */
.xw-music-disc-square{background-color:var(--xw-bg);background-image:radial-gradient(rgba(120,110,95,.16) 1px,transparent 1px);background-size:9px 9px;border:1px solid rgba(150,140,125,.12)}
.dsq-disc{position:absolute;top:50%;left:52%;width:min(47cqw,60cqh);aspect-ratio:1;transform:translateY(-50%);border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 40% 32%,#333,#101010 62%,#242424 100%);box-shadow:0 12px 22px -12px rgba(0,0,0,.55);cursor:pointer;z-index:1}
.has-name .dsq-disc{top:44%}
.dsq-disc.spinning{animation:xw-spin 10s linear infinite}
.dsq-grooves{position:absolute;inset:0;border-radius:inherit;background:repeating-radial-gradient(circle at 50% 50%,rgba(255,255,255,.07) 0 1px,transparent 1px 4px)}
.dsq-hole{width:17%;aspect-ratio:1;border-radius:50%;background:#f2efe8;box-shadow:inset 0 0 0 1px rgba(0,0,0,.15);z-index:2}
.dsq-cover{position:absolute;top:50%;left:11%;width:min(47cqw,60cqh);aspect-ratio:1;transform:translateY(-50%) rotate(-3deg);border-radius:16%;overflow:hidden;display:grid;place-items:center;background:#eee;color:#a19a8c;font-size:clamp(12px,6cqw,20px);box-shadow:0 10px 22px -12px rgba(60,50,40,.55),0 0 0 3px rgba(255,255,255,.75);z-index:2}
.has-name .dsq-cover{top:44%}
.dsq-cover img{width:100%;height:100%;object-fit:cover;display:block}
.dsq-cover i{font-style:normal}
.dsq-name{position:absolute;left:6%;right:6%;bottom:5%;overflow:hidden;color:#5c564c;font-size:clamp(7px,3.6cqw,10px);text-align:center;text-overflow:ellipsis;white-space:nowrap}

/* ============ 打卡墙 · 热力值 ============ */
.xw-habit-widget{display:flex;flex-direction:column;gap:clamp(3px,1.5cqh,7px);padding:clamp(8px,3.2cqw,14px);background:var(--theme-surface);border:1px solid color-mix(in srgb,var(--theme-text) 7%,transparent);box-shadow:0 18px 40px -36px rgba(50,45,40,.7)}
.hb-top{flex:none;display:flex;align-items:flex-end;justify-content:space-between;gap:10px}
.hb-copy{display:flex;flex-direction:column;gap:1px;min-width:0}
.hb-kicker{color:var(--theme-muted);font-size:clamp(5px,2.2cqw,7.5px);font-weight:650;letter-spacing:.18em;text-transform:uppercase}
.hb-copy strong{overflow:hidden;color:var(--theme-text);font-size:clamp(7px,3.2cqw,11px);font-weight:520;letter-spacing:.01em;text-overflow:ellipsis;white-space:nowrap}
.hb-stats{display:flex;flex:none;gap:clamp(7px,3.4cqw,14px);color:var(--theme-muted);font-size:clamp(5px,2.2cqw,7.5px);letter-spacing:.06em}
.hb-stats span{display:flex;align-items:baseline;gap:2px}.hb-stats b{color:var(--theme-text);font-family:Georgia,'Times New Roman',serif;font-size:clamp(10px,4.8cqw,15px);font-weight:400;letter-spacing:0;font-variant-numeric:tabular-nums}
.hb-calendar{flex:1;min-height:0;display:grid;grid-template-columns:auto minmax(0,1fr);gap:clamp(2px,1.2cqw,5px)}
.hb-weekdays{display:grid;grid-template-rows:repeat(7,minmax(0,1fr));align-items:center;color:var(--theme-muted);font-size:clamp(4px,1.9cqw,6.5px);line-height:1;text-align:right}
.hb-main{min-width:0;min-height:0;display:flex;flex-direction:column;gap:clamp(1px,.7cqw,3px)}
.hb-months{flex:none;height:clamp(5px,2.6cqh,10px);display:grid;grid-template-columns:repeat(var(--hb-weeks,53),minmax(0,1fr));gap:clamp(1px,.55cqw,2.5px);overflow:hidden;color:var(--theme-muted);font-size:clamp(4px,1.8cqw,6px);line-height:1;white-space:nowrap}
.hb-months span{min-width:0;overflow:visible;grid-row:1}
.hb-grid{flex:1;min-height:0;display:grid;grid-auto-flow:column;grid-template-rows:repeat(7,minmax(0,1fr));grid-template-columns:repeat(var(--hb-weeks,53),minmax(0,1fr));gap:clamp(1px,.55cqw,2.5px)}
.hb-cell{position:relative;min-width:0;min-height:0;border-radius:clamp(1px,.5cqw,2px);background:color-mix(in srgb,var(--theme-text) 8%,var(--theme-surface));box-shadow:inset 0 0 0 .5px color-mix(in srgb,var(--theme-text) 5%,transparent);transition:background .2s ease,transform .15s ease}
.hb-cell.on:hover{transform:scale(1.18);z-index:2}.hb-cell.today{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--xw-accent) 70%,transparent)}.hb-cell.future{opacity:.22}.hb-cell.on{border-radius:inherit}
.hb-foot{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;color:var(--theme-muted);font-size:clamp(4.5px,1.9cqw,7px);letter-spacing:.04em}
.hb-legend{display:flex;align-items:center;gap:clamp(2px,.9cqw,4px)}.hb-legend i{width:clamp(5px,1.8cqw,8px);height:clamp(5px,1.8cqw,8px);display:block;border-radius:1.5px;background:color-mix(in srgb,var(--theme-text) 8%,var(--theme-surface));box-shadow:inset 0 0 0 .5px color-mix(in srgb,var(--theme-text) 5%,transparent)}

/* ============ 天气 ============ */
.xw-weather-widget{display:grid;place-items:center;padding:clamp(4px,2.2cqw,8px);background:transparent}
.wt-card{position:relative;width:100%;height:100%;overflow:hidden;display:flex;flex-direction:column;justify-content:center;gap:clamp(4px,2.4cqh,9px);padding:clamp(6px,3.4cqw,12px);border-radius:calc(var(--widget-radius,20px) * .85);background:#e9e9e7}
.wt-bg{position:absolute;inset:0;background-size:cover;background-position:center;background-repeat:no-repeat;opacity:.52;pointer-events:none;z-index:0}
.wt-pill{position:relative;z-index:1;display:flex;align-items:center;gap:clamp(5px,2.8cqw,10px);padding:clamp(4px,2.2cqw,8px) clamp(5px,2.6cqw,9px);border-radius:999px;background:rgba(255,255,255,.84)}
.wt-ava{flex:none;width:clamp(22px,19cqw,40px);aspect-ratio:1;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:#e2ded8;color:#a9a29a;font-size:clamp(8px,4cqw,14px)}
.wt-ava img{width:100%;height:100%;object-fit:cover;display:block}
.wt-weather{display:flex;flex-direction:column;gap:1px;min-width:0;color:#5f5a52}
.wt-row{display:flex;align-items:baseline;gap:5px}
.wt-row em{font-style:normal;font-size:clamp(5px,2.4cqw,8px)}
.wt-row b{font-size:clamp(9px,4.4cqw,15px);font-weight:600;letter-spacing:-.02em}
.wt-weather small{font-size:clamp(4.5px,2.1cqw,7px);color:#8c8579;letter-spacing:.03em}
.wt-note{flex:1;min-width:0;overflow:hidden;padding-left:4px;color:#6a645b;font-size:clamp(5px,2.3cqw,8px);letter-spacing:.03em;text-overflow:ellipsis;white-space:nowrap}

/* ============ 在一起时间 ============ */
.xw-days-photo-widget{background:#151515}
.dp-card{position:relative;width:100%;height:100%;overflow:hidden;background:#1a1a1a}
.dp-card>img{width:100%;height:100%;object-fit:cover;display:block;filter:grayscale(.2) contrast(.95)}
.dp-shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.18),rgba(0,0,0,.02) 42%,rgba(0,0,0,.45))}
.dp-month{position:absolute;top:5%;right:7%;display:flex;flex-direction:column;align-items:flex-end;color:#fff;line-height:1}
.dp-month b{font-size:clamp(12px,6.6cqw,24px);font-weight:700;letter-spacing:-.02em}
.dp-month small{font-size:clamp(4px,2.1cqw,6.5px);letter-spacing:.05em;opacity:.88}
.dp-side{position:absolute;right:7%;bottom:5%;display:flex;flex-direction:column;align-items:flex-end;color:#fff}
.dp-side em{font-style:normal;font-size:clamp(4.5px,2.1cqw,7.5px);letter-spacing:.04em;opacity:.92}
.dp-side strong{font-size:clamp(20px,10.5cqw,40px);font-weight:700;line-height:1;letter-spacing:-.03em}

/* ============ 情侣头像 ============ */
.xw-couple-avatar-widget{background:transparent}
.ca-card{position:relative;width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(4px,2.2cqh,9px);padding:clamp(8px,4.2cqw,15px);border-radius:calc(var(--widget-radius,20px) * .82);background:var(--ca-bg,#f7dede);overflow:hidden}
.ca-dots{position:absolute;inset:0;background-image:radial-gradient(rgba(255,255,255,.8) 1.4px,transparent 1.4px);background-size:12px 12px;opacity:.85}
.ca-pills{position:relative;display:flex;flex-direction:column;align-items:center;gap:2px;width:100%;z-index:1}
.ca-pill{max-width:94%;overflow:hidden;padding:2px 8px;border-radius:999px;font-size:clamp(4.5px,2.1cqw,7px);letter-spacing:.03em;text-overflow:ellipsis;white-space:nowrap}
.ca-pill.light{background:rgba(255,255,255,.75);color:#6b645c}
.ca-pill.dark{background:#2d2b2a;color:#f3f0ec}
.ca-people{position:relative;display:flex;align-items:center;gap:clamp(3px,2cqw,8px);z-index:1}
.ca-person{display:flex;flex-direction:column;align-items:center;gap:2px}
.ca-ava{width:clamp(30px,26cqw,54px);aspect-ratio:1;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:rgba(255,255,255,.72);color:#b1a49a;box-shadow:0 0 0 3px rgba(255,255,255,.82)}
.ca-ava img{width:100%;height:100%;object-fit:cover;display:block}
.ca-person small{font-size:clamp(4.5px,2.1cqw,7.5px);color:#4e4a45;letter-spacing:.02em}
.ca-heart{color:#5c5752;font-size:clamp(7px,3.2cqw,12px);line-height:1}

/* ============ 头像纪念日 ============ */
.xw-couple-days-widget{background:linear-gradient(155deg,#8f8f8f,#c7c7c7 52%,#e8e8e8);color:#fff}
.cd-card{position:relative;z-index:1;width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(2px,1.2cqh,5px);padding:clamp(6px,3.2cqw,12px);text-align:center;text-shadow:0 1px 6px rgba(0,0,0,.2)}
.cd-card>:not(.xw-bg){position:relative;z-index:1}
.cd-days{font-size:clamp(18px,9.6cqw,34px);font-weight:800;line-height:1;letter-spacing:-.03em}
.cd-days small{font-size:.42em;font-weight:500;margin-left:2px}
.cd-people{display:flex;gap:clamp(4px,2.4cqw,10px);margin:2px 0}
.cd-ava{width:clamp(26px,21cqw,44px);aspect-ratio:1;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:rgba(255,255,255,.36);box-shadow:0 0 0 2px rgba(255,255,255,.6),0 4px 10px -6px rgba(0,0,0,.35);color:#fff}
.cd-ava img{width:100%;height:100%;object-fit:cover;display:block}
.cd-cap{font-size:clamp(4.5px,2.2cqw,7.5px);letter-spacing:.04em}
.cd-date{font-size:clamp(4px,1.9cqw,6.5px);letter-spacing:.08em;opacity:.85}

/* ============ 雾面飘雪 ============ */
.xw-couple-snow-widget{background:#f4f4f2;overflow:hidden}
.cs-card{position:relative;width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(2px,1.2cqh,5px);padding:clamp(7px,3.4cqw,13px);overflow:hidden;background:linear-gradient(160deg,#fdfdfc,#e8ecee);color:#575756}
.cs-photo{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.8}
.cs-snow{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:1}
.cs-snow i{position:absolute;top:-8%;border-radius:50%;background:#fff;box-shadow:0 0 5px rgba(255,255,255,.95);animation-name:cs-fall;animation-timing-function:linear;animation-iteration-count:infinite}
.cs-people{position:relative;display:flex;gap:clamp(5px,3cqw,10px);z-index:2}
.cs-ava{width:clamp(26px,22cqw,44px);aspect-ratio:1;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:rgba(255,255,255,.72);box-shadow:0 0 0 2px rgba(255,255,255,.85);color:#b3b6b8}
.cs-ava img{width:100%;height:100%;object-fit:cover;display:block}
.cs-cap{position:relative;font-size:clamp(4.5px,2.1cqw,7.5px);letter-spacing:.06em;z-index:2}
.cs-days{position:relative;font-size:clamp(18px,9.6cqw,34px);font-weight:600;letter-spacing:-.03em;line-height:1;z-index:2}
.cs-days small{font-size:.4em;margin-left:1px}
@keyframes cs-fall{0%{transform:translate3d(0,-10%,0)}100%{transform:translate3d(8px,760%,0)}}

/* ============ 情侣相册 ============ */
.xw-couple-album-widget{background:transparent}
.cab-card{position:relative;width:100%;height:100%;display:grid;place-items:center;padding:clamp(7px,2.8cqw,13px) clamp(10px,4cqw,18px);border-radius:calc(var(--widget-radius,20px) * .82);background:#f5f5f3;overflow:hidden;box-shadow:0 16px 34px -28px rgba(50,44,36,.5)}
.cab-dots{position:absolute;inset:0;background-image:radial-gradient(rgba(150,150,148,.3) 1.2px,transparent 1.2px);background-size:12px 12px}
.cab-wing{position:absolute;top:44%;width:9%;color:#b3b6b6;opacity:.95}
.cab-wing.left{left:1.5%}
.cab-wing.right{right:1.5%}
.cab-pages{position:relative;display:grid;grid-template-columns:1fr 1fr;gap:clamp(2px,1.2cqw,4px);width:calc(100% - clamp(18px,8cqw,38px));height:100%;padding:clamp(4px,1.8cqw,8px);background:#fff;box-shadow:0 8px 18px -12px rgba(50,44,36,.45)}
.cab-page{display:grid;place-items:center;overflow:hidden;background:#efeeea;color:#b6b0a5;font-size:clamp(8px,3.6cqw,14px)}
.cab-page img{width:100%;height:100%;object-fit:cover;display:block;filter:grayscale(.35)}
.cab-spiral{position:absolute;left:50%;top:5%;bottom:5%;width:8px;transform:translateX(-50%);background-image:repeating-linear-gradient(to bottom,transparent 0 6px,rgba(150,145,138,.8) 6px 8px,transparent 8px 14px)}
.cab-cap{position:absolute;left:8%;bottom:5%;color:#6f6a61;font-family:Georgia,'Times New Roman',serif;font-size:clamp(4.5px,2cqw,7.5px);font-style:italic}
.cab-days{position:absolute;right:7%;bottom:4%;color:#4a453d;font-size:clamp(8px,3.6cqw,14px);font-weight:600;letter-spacing:-.01em}
.cab-days small{font-size:.6em;font-weight:400;margin-left:1px}

/* ============ 记账 ============ */
.xw-ledger-widget{display:flex;flex-direction:column;gap:clamp(2px,1.2cqh,6px);padding:clamp(8px,4cqw,14px);background:var(--theme-surface);border:1px solid color-mix(in srgb,var(--theme-text) 7%,transparent);box-shadow:0 18px 40px -36px rgba(50,45,40,.7)}
.lg-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.lg-head strong{color:var(--theme-muted);font-size:clamp(6px,2.7cqw,9px);font-weight:600;letter-spacing:.15em;text-transform:uppercase}
.lg-head small{color:var(--theme-muted);font-size:clamp(5px,2.3cqw,8px);letter-spacing:.06em;opacity:.8}
.lg-amount{color:var(--theme-text-strong);font-size:clamp(16px,9.6cqw,28px);font-weight:300;font-variant-numeric:tabular-nums;letter-spacing:-.045em;line-height:1.1}
.lg-amount i{font-style:normal;margin-right:1px;font-size:.55em;font-weight:400;opacity:.5}
.lg-track{height:2px;border-radius:99px;background:color-mix(in srgb,var(--theme-text) 10%,transparent);overflow:hidden;margin-top:auto}
.lg-track i{display:block;height:100%;border-radius:inherit;background:var(--xw-accent);opacity:.85}
.lg-foot{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:auto}
.lg-foot em{font-style:normal;color:var(--theme-muted);font-size:clamp(5px,2.3cqw,7.5px);letter-spacing:.04em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lg-ring{width:min(36cqw,52cqh);aspect-ratio:1;border-radius:50%;display:grid;place-items:center;align-self:flex-end;margin-top:auto}
.lg-ring-inner{width:72%;aspect-ratio:1;border-radius:50%;background:var(--theme-surface);display:grid;place-items:center;color:var(--theme-text);font-size:clamp(6px,3.2cqw,10px);font-weight:300;font-variant-numeric:tabular-nums}
.style-ring.xw-ledger-widget{padding-right:clamp(8px,4cqw,14px)}
.style-ring .lg-foot{width:100%}

/* ============ 雾面唱片 ============ */
.xw-music-mist-wide{background:#f7f5f1;border:1px solid rgba(150,140,125,.14);overflow:hidden}
.mm-bg{position:absolute;inset:-14%;width:128%;height:128%;object-fit:cover;transform:scale(1.05)}
.mm-wash{position:absolute;inset:0;background:linear-gradient(104deg,rgba(255,255,255,.5),rgba(255,255,255,.16) 46%,rgba(255,255,255,.38));pointer-events:none}
.mm-body{position:relative;display:grid;grid-template-columns:minmax(0,37%) minmax(0,1fr);align-items:center;gap:clamp(4px,2cqw,10px);height:100%;padding:clamp(8px,3.2cqw,14px)}
.mm-art{display:flex;flex-direction:column;justify-content:center;gap:clamp(2px,1.2cqh,6px);min-width:0;height:100%}
.mm-plate{position:relative;width:min(100%,80cqh);aspect-ratio:1;margin-left:2%}
.mm-disc{position:absolute;left:42%;top:7%;width:76%;aspect-ratio:1;border-radius:50%;background:radial-gradient(circle at 42% 32%,#3c3c3c,#111 60%,#282828 100%);box-shadow:0 10px 22px -12px rgba(20,20,20,.55);z-index:1}
.mm-disc.spinning{animation:xw-spin 11s linear infinite}
.mm-grooves{position:absolute;inset:0;border-radius:inherit;background:repeating-radial-gradient(circle at 50% 50%,rgba(255,255,255,.09) 0 1px,transparent 1px 4px)}
.mm-hole{position:absolute;top:50%;left:50%;width:7%;aspect-ratio:1;border-radius:50%;transform:translate(-50%,-50%);background:rgba(245,243,238,.85)}
.mm-sleeve{position:absolute;left:0;top:4%;width:74%;height:92%;z-index:2;display:grid;place-items:center;overflow:hidden;background:#f2efe9;color:#a8a196;box-shadow:0 10px 24px -14px rgba(50,45,40,.55),0 0 0 1px rgba(255,255,255,.7);transform:rotate(-2.4deg)}
.mm-sleeve img{width:100%;height:100%;object-fit:cover;display:block;filter:saturate(.9) brightness(1.04)}
.mm-sleeve i{font-style:normal;font-size:clamp(12px,5cqw,20px)}
.mm-sign{overflow:hidden;margin-top:1px;color:#6f6a62;font-family:Georgia,'Times New Roman',serif;font-size:clamp(5px,2.2cqw,8px);font-style:italic;letter-spacing:.16em;text-overflow:ellipsis;white-space:nowrap}
.mm-info{min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;text-align:center;color:var(--xw-accent)}
.mm-title{max-width:100%;overflow:hidden;font-size:clamp(10px,min(4.6cqw,8.6cqh),19px);font-weight:600;letter-spacing:.01em;line-height:1.25;text-overflow:ellipsis;white-space:nowrap}
.mm-source{max-width:100%;overflow:hidden;opacity:.62;font-size:clamp(6px,2.8cqw,9px);letter-spacing:.06em;text-overflow:ellipsis;white-space:nowrap}
.mm-track{width:74%;height:1px;margin:clamp(4px,2.4cqh,10px) 0 0;background:color-mix(in srgb,var(--xw-accent) 20%,transparent);overflow:hidden}
.mm-track i{display:block;height:100%;background:var(--xw-accent);opacity:.7}
.mm-controls{display:flex;align-items:center;justify-content:center;gap:clamp(5px,2.4cqw,12px);margin-top:clamp(4px,2.2cqh,9px)}
.mm-controls button{width:clamp(14px,4.8cqw,19px);height:clamp(14px,4.8cqw,19px);display:grid;place-items:center;padding:0;border:0;background:none;color:currentColor;opacity:.78;cursor:pointer;transition:opacity .16s ease,transform .16s ease}
.mm-controls button:hover{opacity:1;transform:translateY(-1px)}
.mm-controls button.liked{opacity:1;color:#c8788a}
.mm-controls svg{width:100%;height:100%;display:block}
.mm-controls .mm-play{width:clamp(24px,8.4cqw,34px);height:clamp(24px,8.4cqw,34px);border-radius:50%;border:1px solid color-mix(in srgb,var(--xw-accent) 45%,transparent);opacity:1}
.mm-controls .mm-play svg{width:48%;height:48%}

/* ============ 大字时钟 ============ */
.xw-clock-note-widget{position:relative;display:flex;flex-direction:column;padding:clamp(9px,3.6cqw,16px) clamp(11px,4.4cqw,20px);background:color-mix(in srgb,var(--theme-text) 5%,var(--theme-surface));border:1px solid color-mix(in srgb,var(--theme-text) 6%,transparent);color:var(--xw-accent)}
.cn-top,.cn-time,.cn-sentence{position:relative;z-index:1}
.cn-top{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:clamp(6px,2.7cqw,10px);letter-spacing:.08em;opacity:.66}
.cn-date{display:flex;align-items:baseline;gap:6px;font-variant-numeric:tabular-nums}
.cn-date i{font-style:normal}
.cn-mood{max-width:58%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;letter-spacing:.02em;opacity:.9}
.cn-time{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;font-size:clamp(30px,min(23cqw,51cqh),84px);font-weight:800;font-variant-numeric:tabular-nums;letter-spacing:-.045em;line-height:1}
.cn-sentence{align-self:flex-end;font-family:Georgia,'Times New Roman',serif;font-size:clamp(6px,2.7cqw,10px);font-style:italic;opacity:.62}

/* ============ 照片小卡 ============ */
.xw-photo-mini-widget{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(3px,1.4cqh,6px);padding:clamp(5px,2.6cqw,10px);background:transparent}
.pm-card{position:relative;flex:1;min-height:0;width:100%;display:flex;align-items:center;justify-content:center;padding:clamp(6px,3.4cqw,13px);border-radius:calc(var(--widget-radius,20px) * .82);background:var(--pm-frame,#fff);box-shadow:0 16px 32px -26px rgba(50,44,36,.55);overflow:hidden}
.pm-shot{position:relative;width:100%;height:100%;overflow:hidden;display:grid;place-items:center;background:#efebe4;border-radius:calc(var(--widget-radius,20px) * .58)}
.pm-shot img{position:absolute;inset:0;width:100%;height:100%;max-width:100%;max-height:100%;object-fit:cover;display:block}
.pm-shot::after{content:'';position:absolute;inset:0;box-shadow:inset 0 0 26px rgba(90,80,65,.10);pointer-events:none}
.pm-empty{color:#b3ada2;font-size:clamp(14px,8cqw,24px)}
.pm-wing{position:absolute;top:44%;width:26%;color:#bdb6a9;z-index:2}
.pm-wing.left{left:-3%}
.pm-wing.right{right:-3%}
.pm-note{position:absolute;top:4%;right:5%;color:#b6afa2;font-size:clamp(6px,4cqw,11px);transform:rotate(12deg);z-index:2}
.pm-note.two{top:2%;right:14%;font-size:clamp(5px,3cqw,9px);transform:rotate(-8deg)}
.pm-cap{position:absolute;left:16%;right:16%;bottom:15%;z-index:3;padding:clamp(2px,1.2cqw,4px) 6px;background:rgba(255,255,255,.76);color:#6b655b;font-family:Georgia,'Times New Roman',serif;font-size:clamp(5px,2.8cqw,9px);font-style:italic;letter-spacing:.1em;text-align:center;box-shadow:0 2px 8px rgba(60,50,40,.08);backdrop-filter:blur(2px)}
.pm-dots{flex:none;display:flex;align-items:center;gap:4px;height:4px}
.pm-dots i{width:4px;height:4px;border-radius:50%;background:rgba(95,88,78,.2);transition:background .2s ease,transform .2s ease}
.pm-dots i.on{background:rgba(95,88,78,.62);transform:scale(1.25)}

/* ============ 三格照片 ============ */
.xw-photo-trio-wide{display:grid;place-items:center;padding:clamp(6px,2.8cqw,12px);background:transparent}
.pt-card{position:relative;width:100%;height:100%;display:grid;place-items:center;padding:clamp(7px,3cqw,14px) clamp(9px,3.8cqw,17px);border-radius:calc(var(--widget-radius,20px) * .82);background:var(--pt-bg,#fff);box-shadow:0 18px 36px -30px rgba(50,44,36,.5)}
.pt-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(4px,2.4cqw,11px);width:100%;height:100%;align-items:center}
.pt-item{margin:0;display:flex;flex-direction:column;gap:clamp(2px,1.2cqh,5px);height:100%;min-width:0;transform:rotate(var(--pt-rot,0deg))}
.pt-i1{--pt-rot:-2.4deg}
.pt-i2{--pt-rot:1.6deg}
.pt-i3{--pt-rot:2.8deg}
.pt-shot{flex:1;min-height:0;overflow:hidden;display:grid;place-items:center;background:#f1eee7;box-shadow:0 0 0 3px #fff,0 8px 16px -12px rgba(50,44,36,.55)}
.pt-shot img{width:100%;height:100%;object-fit:cover;display:block;filter:saturate(.92)}
.pt-empty{color:#b6afa2;font-size:clamp(10px,5cqw,16px)}
.pt-item figcaption{flex:none;overflow:hidden;color:#7d776c;font-family:Georgia,'Times New Roman',serif;font-size:clamp(4.5px,2.2cqw,8px);font-style:italic;letter-spacing:.06em;text-align:center;text-overflow:ellipsis;white-space:nowrap}
.pt-bow{position:absolute;top:5%;left:4%;width:11%;color:#c9c2b5;opacity:.85}
.pt-notes{position:absolute;top:6%;left:44%;color:#c3bbae;font-size:clamp(5px,2.6cqw,9px);letter-spacing:.1em;transform:rotate(-6deg);opacity:.8}
.pt-spark{position:absolute;color:#c9c2b5;font-size:clamp(4px,2.4cqw,8px);opacity:.8}
.pt-spark.s1{top:10%;right:8%}
.pt-spark.s2{bottom:12%;right:5%}

/* ============ 日常便条 ============ */
.xw-daily-note-mini,.xw-daily-note-wide,.xw-daily-note-large{display:grid;padding:clamp(4px,2.2cqw,9px);background:transparent}
.dn-card{position:relative;isolation:isolate;width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;overflow:hidden;padding:clamp(9px,4.4cqw,17px);border-radius:calc(var(--widget-radius,20px) * .82);background:var(--theme-surface-alt,#fff);color:#8a8478;box-shadow:0 18px 36px -30px rgba(50,44,36,.5)}
.dn-bg{position:absolute;inset:0;background-size:cover;background-position:center;background-repeat:no-repeat;opacity:.58;pointer-events:none;z-index:0}
.dn-confetti{position:absolute;inset:0;z-index:0;background-image:radial-gradient(var(--xw-accent) .9px,transparent .9px);background-size:11px 11px;opacity:.32;pointer-events:none;mask-image:radial-gradient(ellipse at 62% 46%,#000 0 40%,transparent 76%);-webkit-mask-image:radial-gradient(ellipse at 62% 46%,#000 0 40%,transparent 76%)}
.dn-head{position:relative;display:flex;align-items:center;gap:clamp(6px,3cqw,11px);z-index:1}
.dn-side{position:relative;display:flex;align-items:center;gap:clamp(5px,2.4cqw,9px);z-index:1}
.dn-avatar{position:relative;z-index:1;flex:none;width:clamp(26px,23cqw,50px);aspect-ratio:1;border-radius:50%;display:grid;place-items:center;overflow:visible;background:#eef2f4;color:#a9b6bd;box-shadow:0 0 0 3px rgba(255,255,255,.9),0 8px 16px -12px rgba(50,44,36,.55)}
.dn-avatar img{width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;filter:saturate(.88)}.extra-widget:not(.is-static) .dn-avatar,.extra-widget:not(.is-static) .pm-shot,.extra-widget:not(.is-static) .pt-item,.extra-widget:not(.is-static) .cab-page,.extra-widget:not(.is-static) .dp-card,.extra-widget:not(.is-static) [class$="-ava"]{cursor:pointer}
.dn-avatar i{font-style:normal;font-size:clamp(9px,4.6cqw,15px)}
.dn-cam{position:absolute;right:-2px;bottom:-2px;display:grid;place-items:center;width:clamp(10px,5.4cqw,16px);height:clamp(10px,5.4cqw,16px);border-radius:50%;background:#fff;color:#a5aeb3;font-size:clamp(5px,2.8cqw,9px);box-shadow:0 2px 5px rgba(60,50,40,.12)}
.dn-tag{position:relative;z-index:1;overflow:hidden;color:#aeb7bb;font-family:Georgia,'Times New Roman',serif;font-size:clamp(4.5px,2.4cqw,8px);font-style:italic;letter-spacing:.1em;text-overflow:ellipsis;white-space:nowrap}
.dn-notes{position:relative;display:flex;flex-direction:column;align-items:flex-end;gap:clamp(4px,2cqh,8px);min-width:0;z-index:1}
.dn-bubble{position:relative;z-index:1;display:flex;align-items:center;justify-content:flex-start;gap:5px;width:fit-content;max-width:100%;align-self:flex-start;padding:clamp(5px,2.8cqw,10px) clamp(8px,3.6cqw,14px);border-radius:14px;background:#f1f0ee;color:#6f6a61;font-size:clamp(5px,2.5cqw,9px);text-align:left;box-shadow:0 6px 16px -14px rgba(50,44,36,.6)}
.dn-bubble.wide{width:fit-content;background:linear-gradient(96deg,#f2f3f7,#efeff5)}
.dn-bubble em{overflow:hidden;font-style:normal;letter-spacing:.03em;text-overflow:ellipsis;white-space:normal;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.dn-clip{flex:none;width:clamp(4px,2cqw,7px);height:auto;color:#b9bfc2;opacity:.9}
.xw-daily-note-mini .dn-card{display:grid;grid-template-columns:auto minmax(0,1fr);grid-template-rows:auto 1fr;align-content:start;align-items:start;column-gap:clamp(6px,3cqw,11px);row-gap:clamp(6px,2.8cqw,11px)}
.xw-daily-note-mini .dn-head{display:contents}
.xw-daily-note-mini .dn-avatar{grid-column:1;grid-row:1 / span 2;align-self:start}
.xw-daily-note-mini .dn-tag{grid-column:2;grid-row:1;align-self:center}
.xw-daily-note-mini .dn-bubble{grid-column:2;grid-row:2;margin-top:0;padding:clamp(8px,4.4cqw,14px) clamp(8px,4cqw,14px);border-radius:14px;background:#f0efed;align-self:start}
.xw-daily-note-wide .dn-card{display:grid;grid-template-columns:auto minmax(0,1fr);align-content:center;align-items:start;gap:clamp(6px,3cqw,14px);padding:clamp(9px,3.6cqw,16px) clamp(11px,4.2cqw,18px)}
.xw-daily-note-wide .dn-side{flex-direction:column;align-items:flex-start;gap:clamp(1px,0.8cqh,4px)}
.xw-daily-note-wide .dn-notes{align-items:flex-start;gap:clamp(3px,2cqh,10px)}
.xw-daily-note-large .dn-card{display:grid;grid-template-columns:auto minmax(0,1fr);grid-template-rows:auto auto auto 1fr;align-content:start;align-items:start;column-gap:clamp(6px,3cqw,12px);row-gap:clamp(3px,1.6cqh,8px);padding:clamp(9px,4.4cqw,16px)}
.xw-daily-note-large .dn-clock,.xw-daily-note-large .dn-split{grid-column:1 / -1}
.xw-daily-note-large .dn-side{display:contents}
.xw-daily-note-large .dn-avatar{grid-column:1;grid-row:3 / span 2;align-self:start}
.xw-daily-note-large .dn-tag{grid-column:2;grid-row:3}
.xw-daily-note-large .dn-notes{grid-column:2;grid-row:4;margin-top:0;align-items:flex-start;gap:clamp(3px,1.4cqh,7px)}
.dn-clock{position:relative;display:flex;align-items:center;justify-content:center;gap:clamp(6px,3cqw,14px);padding:clamp(5px,2.6cqw,10px) clamp(8px,3.6cqw,14px);border-radius:999px;background:color-mix(in srgb,var(--theme-text) 6%,var(--theme-surface-alt,#fff));color:#8d8880;z-index:1}
.dn-clock-copy{display:flex;flex-direction:column;align-items:center;gap:1px;line-height:1.15}
.dn-clock-copy small{font-size:clamp(5px,2.3cqw,8px);letter-spacing:.14em;opacity:.75;font-variant-numeric:tabular-nums}
.dn-clock-copy b{font-size:clamp(11px,6.2cqw,20px);font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:.02em}
.dn-star{color:#b9b3a8;font-size:clamp(7px,3.4cqw,12px)}
.dn-split{display:flex;align-items:center;gap:clamp(5px,2.4cqw,10px);padding:clamp(1px,0.8cqh,4px) 0;z-index:1}
.dn-split i{flex:1;height:1px;background:color-mix(in srgb,var(--theme-text) 16%,transparent)}
.dn-split em{font-style:normal;color:#a9a294;font-size:clamp(4.5px,2.2cqw,8px);letter-spacing:.06em}
.xw-daily-note-large .dn-notes{margin-top:auto;align-items:stretch;gap:clamp(3px,1.4cqh,7px)}

/* ============ 简约时钟 / 日历 ============ */
.ckx{position:relative;display:flex;box-sizing:border-box;width:100%;height:100%;overflow:hidden;border-radius:inherit;box-shadow:0 18px 40px -34px rgba(40,36,32,.5)}
.ckx-bg{position:absolute;inset:0;z-index:0;background-size:cover;background-position:center;background-repeat:no-repeat;pointer-events:none}
.ckx>:not(.ckx-bg){position:relative;z-index:1}
.ckx-mini{flex-direction:column;align-items:center;justify-content:center;gap:clamp(3px,2cqh,9px);padding:clamp(8px,4cqw,16px)}
.ckx-face{position:relative;flex:none;display:block;aspect-ratio:1;border-radius:50%;box-shadow:inset 0 0 0 1px color-mix(in srgb,currentColor 14%,transparent)}
.ckx-mini .ckx-face{width:clamp(24px,32cqw,52px)}
.ckx-wide{align-items:center;gap:clamp(9px,4cqw,22px);padding:clamp(8px,3cqw,16px) clamp(12px,4.6cqw,22px)}
.ckx-wide .ckx-face{height:min(calc(100% - 2px),46cqw);width:auto}
.ckx-large{flex-direction:column;align-items:center;justify-content:center;gap:clamp(5px,1.8cqh,13px);padding:clamp(12px,5cqw,24px)}
.ckx-large .ckx-face{width:min(50cqw,38cqh)}
.ckx-tick{position:absolute;inset:0;display:block}
.ckx-tick::before{content:'';position:absolute;left:50%;top:7%;width:1px;height:9%;background:currentColor;opacity:.4;transform:translateX(-50%)}
.ckx-hand{position:absolute;left:50%;bottom:50%;border-radius:2px;background:currentColor;transform-origin:50% 100%}
.ckx-hand.h{width:2px;height:25%;margin-left:-1px}
.ckx-hand.m{width:1.5px;height:35%;margin-left:-.75px}
.ckx-hand.s{width:1px;height:40%;margin-left:-.5px;opacity:.6;transform-origin:50% 92%}
.ckx-pin{position:absolute;left:50%;top:50%;width:7%;height:7%;border-radius:50%;background:currentColor;transform:translate(-50%,-50%)}
.ckx-body{display:flex;flex-direction:column;justify-content:center;gap:clamp(3px,1.4cqh,8px);min-width:0;height:100%}
.ckx-time{font-weight:600;line-height:1;letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap}
.ckx-mini .ckx-time{font-size:min(15cqw,12cqh)}
.ckx-wide .ckx-time{font-size:min(9cqw,15cqh)}
.ckx-large .ckx-time{font-size:min(17cqw,11cqh)}
.ckx-meta{display:flex;align-items:center;gap:clamp(4px,2cqw,9px);color:color-mix(in srgb,currentColor 52%,transparent);font-size:clamp(4.5px,2.5cqw,9px);letter-spacing:.08em;font-variant-numeric:tabular-nums;white-space:nowrap}
.ckx-meta i{width:1px;height:.9em;background:currentColor;opacity:.35}
.ckx-week{display:flex;align-items:center;gap:clamp(2px,1.2cqw,6px)}
.ckx-wide .ckx-week,.ckx-large .ckx-week{margin-top:clamp(2px,1.4cqh,8px)}
.ckx-week span{display:grid;place-items:center;min-width:clamp(11px,6cqw,20px);height:clamp(11px,6cqw,20px);border-radius:50%;color:color-mix(in srgb,currentColor 56%,transparent);font-size:clamp(4.5px,2.5cqw,9px);font-variant-numeric:tabular-nums}
.ckx-week span.on{background:currentColor;color:#fff;font-weight:600}

/* ============ 备忘便签 ============ */
.mmx{position:relative;isolation:isolate;display:flex;box-sizing:border-box;width:100%;height:100%;overflow:hidden;background:#fff;border-radius:inherit;box-shadow:0 18px 40px -34px rgba(40,36,32,.45)}
.mmx-bg{position:absolute;inset:0;background-size:cover;background-position:center;background-repeat:no-repeat;pointer-events:none;z-index:0}
.mmx-head,.mmx-list,.mmx-side{position:relative;z-index:1}
.mmx-mini{flex-direction:column;gap:clamp(4px,2.4cqh,10px);padding:clamp(8px,4cqw,14px)}
.mmx-head{display:flex;align-items:flex-start;gap:clamp(5px,3cqw,10px)}
.mmx-photo{position:relative;display:grid;place-items:center;flex:none;width:clamp(28px,30cqw,52px);aspect-ratio:1;overflow:hidden;background:#f4f2ef;color:#c8c2b8;font-size:clamp(8px,3.4cqw,14px);clip-path:polygon(4% 1%,96% 2%,100% 95%,3% 100%)}
.mmx-photo img{display:block;width:100%;height:100%;object-fit:cover;filter:grayscale(.4) contrast(1.03)}
.mmx-date{display:flex;flex-direction:column;gap:1px;font-variant-numeric:tabular-nums}
.mmx-date b{font-size:clamp(15px,9cqw,26px);font-weight:600;line-height:.92;letter-spacing:-.02em}
.mmx-mini .mmx-date b,.mmx-mini .mmx-num{font-size:min(15cqw,9cqh)}
.mmx-wide .mmx-date b{font-size:min(7cqw,12cqh)}
.mmx-date small{font-size:clamp(4px,2.1cqw,8px);letter-spacing:.12em;opacity:.45}
.mmx-num{margin-left:auto;font-size:clamp(15px,9cqw,26px);font-weight:500;line-height:1;opacity:.85}
.mmx-list{display:flex;flex:1;flex-direction:column;justify-content:center;gap:clamp(3px,1.6cqh,8px);min-height:0;min-width:0}
.mmx-line{display:flex;align-items:center;gap:clamp(3px,1.6cqw,7px);padding-bottom:clamp(2px,1.1cqh,6px);border-bottom:1px dashed color-mix(in srgb,currentColor 20%,transparent)}
.mmx-line i{flex:none;font-style:normal;font-size:clamp(7px,2.8cqw,11px);font-weight:700;line-height:1;opacity:.68}
.mmx-line em{overflow:hidden;font-style:normal;font-size:clamp(5px,2.9cqw,11px);letter-spacing:.02em;line-height:1.3;text-overflow:ellipsis;white-space:nowrap}
.mmx-wide{align-items:stretch;gap:clamp(8px,3.2cqw,18px);padding:clamp(9px,3.4cqw,16px)}
.mmx-side{display:flex;flex:none;flex-direction:column;gap:clamp(3px,1.2cqh,7px);width:clamp(46px,25cqw,108px)}
.mmx-wide .mmx-photo{width:100%}
.mmx-wide .mmx-date{flex-direction:row;align-items:baseline;gap:clamp(2px,1.4cqw,6px)}
.mmx-wide .mmx-num{font-size:clamp(10px,5.4cqw,18px)}
.mmx-wide .mmx-list{justify-content:space-between;padding-top:clamp(1px,.8cqh,5px)}

/* ============ ins 相片日历 ============ */
.pcx{position:relative;display:flex;flex-direction:column;gap:clamp(3px,1.8cqh,9px);box-sizing:border-box;width:100%;height:100%;padding:clamp(8px,3.2cqw,15px);background:#101010;color:#f4f2ee;border-radius:inherit;box-shadow:0 20px 44px -34px rgba(0,0,0,.9)}
.pcx-top{display:flex;align-items:center;gap:clamp(4px,1.6cqw,8px)}
.pcx-pill{display:inline-flex;align-items:center;gap:4px;padding:clamp(2px,1.4cqh,5px) clamp(6px,2.4cqw,11px);border-radius:999px;background:rgba(255,255,255,.09);color:rgba(255,255,255,.86);font-size:clamp(4.5px,2.2cqw,8px);letter-spacing:.06em;white-space:nowrap}
.pcx-pill.heart{margin-left:auto;color:#fff}
.pcx-cap{overflow:hidden;color:rgba(255,255,255,.58);font-size:clamp(4.5px,2.3cqw,8px);letter-spacing:.1em;text-overflow:ellipsis;white-space:nowrap}
.pcx-row{display:grid;flex:1;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(3px,1.5cqw,9px);min-height:0}
.pcx-shot{position:relative;display:grid;place-items:center;overflow:hidden;background:#232323;color:rgba(255,255,255,.45);font-size:clamp(9px,4cqw,16px)}
.pcx-shot img{display:block;width:100%;height:100%;object-fit:cover;filter:saturate(.94) contrast(1.02)}

/* ============ 简约日记便签 ============ */
.dyx{position:relative;display:flex;flex-direction:column;box-sizing:border-box;width:100%;height:100%;padding:clamp(10px,3.6cqw,18px);background:#fff;border-radius:inherit;box-shadow:0 18px 40px -34px rgba(40,36,32,.45)}
.dyx-top{display:flex;align-items:center;justify-content:space-between}
.dyx-top b{font-family:Georgia,'Times New Roman',serif;font-size:clamp(9px,4.4cqw,20px);font-weight:500;letter-spacing:.02em;font-variant-numeric:tabular-nums}
.dyx-icon{display:grid;place-items:center;width:clamp(11px,4.8cqw,20px);height:clamp(11px,4.8cqw,20px);opacity:.5}
.dyx-icon svg{width:100%;height:100%}
.dyx-text{display:grid;flex:1;align-content:center;overflow:hidden;margin:0;font-family:Georgia,'Times New Roman',serif;font-size:clamp(8px,4.8cqw,21px);font-style:italic;letter-spacing:.01em;line-height:1.45;text-align:center;white-space:pre-line}
.extra-widget:not(.is-static) .pcx-shot,.extra-widget:not(.is-static) .mmx-photo{cursor:pointer}

/* ============ ins 灰暴力熊周历 ============ */
.wkx{position:relative;display:flex;box-sizing:border-box;width:100%;height:100%;flex-direction:column;gap:clamp(5px,2.2cqh,11px);padding:clamp(9px,3.4cqw,16px);background:#fff;border-radius:inherit;box-shadow:0 18px 40px -34px rgba(40,36,32,.4)}
.wkx-top{display:flex;align-items:center;gap:clamp(6px,2.8cqw,13px);min-width:0}
.wkx-ava{display:grid;flex:none;place-items:center;width:clamp(26px,16cqw,46px);aspect-ratio:1;overflow:hidden;border-radius:50%;background:#efece7;color:#b7b0a6;font-size:clamp(7px,3cqw,12px)}
.wkx-ava img{display:block;width:100%;height:100%;object-fit:cover}
.wkx-copy{display:flex;flex:1;flex-direction:column;gap:1px;min-width:0}
.wkx-weather{display:flex;align-items:baseline;gap:clamp(3px,1.6cqw,7px)}
.wkx-weather em{font-style:normal;font-size:clamp(5px,2.7cqw,10px);letter-spacing:.06em;opacity:.7}
.wkx-weather b{font-size:clamp(9px,5.2cqw,18px);font-weight:600;letter-spacing:-.01em}
.wkx-note{overflow:hidden;font-size:clamp(5px,2.6cqw,9.5px);letter-spacing:.02em;opacity:.72;text-overflow:ellipsis;white-space:nowrap}
.wkx-clock{display:flex;flex:none;align-items:center;gap:clamp(2px,1.2cqw,5px);margin-left:auto}
.wkx-clock b{font-size:clamp(7px,3.4cqw,12px);font-weight:600;font-variant-numeric:tabular-nums}
.wkx-clock i{display:block;width:clamp(6px,2.8cqw,12px);height:clamp(6px,2.8cqw,12px);opacity:.45}
.wkx-clock svg{width:100%;height:100%}
.wkx-week{position:relative;display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:clamp(1px,.8cqw,4px);margin-top:auto;padding:clamp(3px,1.4cqw,7px);border-radius:999px;background:#f6f4f1}
.wkx-day{position:relative;display:flex;flex-direction:column;align-items:center;gap:1px;padding:clamp(2px,1.2cqh,5px) 0;border-radius:999px}
.wkx-day b{font-size:clamp(6px,3cqw,11px);font-weight:600;font-variant-numeric:tabular-nums}
.wkx-day small{font-size:clamp(3.6px,1.9cqw,6.5px);letter-spacing:.02em;opacity:.5;white-space:nowrap}
.wkx-day.on{background:#fff;box-shadow:0 4px 10px -6px rgba(60,52,44,.5)}
.wkx-day.on small{opacity:.78}
.wkx-heart{position:absolute;top:-7px;left:50%;font-size:clamp(5px,2.4cqw,9px);font-style:normal;opacity:.55;transform:translateX(-50%)}

/* ============ ins 周历 ============ */
.wks-body{display:flex;flex:1;align-items:center;gap:clamp(7px,3.2cqw,15px);min-height:0}
.wks-ava{display:grid;flex:none;place-items:center;width:clamp(32px,15cqw,58px);aspect-ratio:1;overflow:hidden;border-radius:50%;background:#f1eee9;color:#b7b0a6;font-size:clamp(7px,3cqw,12px)}
.wks-ava img{display:block;width:100%;height:100%;object-fit:cover;filter:saturate(.92)}
.wks-copy{display:flex;flex-direction:column;gap:clamp(3px,1.6cqh,7px);min-width:0}
.wks-line1{overflow:hidden;font-size:clamp(5px,2.5cqw,9.5px);letter-spacing:.02em;opacity:.68;text-overflow:ellipsis;white-space:nowrap}
.wks-line2{overflow:hidden;font-size:clamp(6px,2.9cqw,11px);font-weight:500;letter-spacing:.01em;text-overflow:ellipsis;white-space:nowrap}
.wks-week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:2px;padding:clamp(2px,1.2cqw,5px);border-radius:999px;background:#f6f4f1}
.wks-week span{display:grid;place-items:center;height:clamp(11px,5.4cqw,20px);border-radius:999px;color:rgba(40,36,32,.5);font-size:clamp(4px,2.1cqw,7.5px);letter-spacing:.06em}
.wks-week span.on{background:#fff;color:#171717;font-weight:600;box-shadow:0 4px 10px -6px rgba(50,44,36,.42)}

/* ============ ins 照片半月历 ============ */
.phx{position:relative;display:flex;flex-direction:column;gap:clamp(2px,1.2cqh,6px);box-sizing:border-box;width:100%;height:100%;padding:clamp(8px,3cqw,14px);background:#fff;border-radius:inherit;box-shadow:0 18px 40px -34px rgba(40,36,32,.4)}
.phx-head{display:flex;align-items:flex-start;gap:clamp(5px,2.4cqw,11px);min-width:0}
.phx-photo{display:grid;place-items:center;overflow:hidden;background:#f2efeb;color:#c2bbb1;font-size:clamp(7px,3cqw,12px);border-radius:clamp(4px,1.8cqw,8px)}
.phx-photo img{display:block;width:100%;height:100%;object-fit:cover}
.phx-photo.a{flex:none;width:clamp(30px,19cqw,56px);aspect-ratio:1.06}
.phx-time{display:flex;flex:1;align-items:flex-start;gap:clamp(4px,2cqw,10px);min-width:0}
.phx-time strong{font-size:min(8.2cqw,9.4cqh);font-weight:600;letter-spacing:-.02em;line-height:1;font-variant-numeric:tabular-nums;white-space:nowrap}
.phx-date{display:flex;flex-direction:column;gap:1px;margin-left:auto;text-align:right}
.phx-date b{font-size:clamp(5px,2.3cqw,9px);font-weight:600;font-variant-numeric:tabular-nums}
.phx-date small{font-size:clamp(3.8px,1.9cqw,7px);opacity:.5}
.phx-orn{overflow:hidden;font-size:clamp(4px,1.9cqw,7px);letter-spacing:.06em;opacity:.4;white-space:nowrap}
.phx-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:clamp(1px,.8cqw,3px) clamp(2px,1.2cqw,6px);margin-top:auto;padding-right:clamp(40px,20cqw,74px)}
.phx-grid span{display:flex;flex-direction:column;align-items:center;gap:1px;padding:clamp(1px,.6cqh,3px) 0;border-radius:5px}
.phx-grid b{font-size:clamp(5px,2.5cqw,10px);font-weight:500;font-variant-numeric:tabular-nums}
.phx-grid small{font-size:clamp(3.4px,1.8cqw,6px);opacity:.42}
.phx-grid span.on{background:#f1eee9}
.phx-grid span.on b{font-weight:700}
.phx-photo.b{position:absolute;right:clamp(8px,3cqw,14px);bottom:clamp(8px,3cqw,14px);width:clamp(34px,18cqw,62px);aspect-ratio:1}

/* ============ 清新时间面板 ============ */
.tpx{position:relative;display:flex;flex-direction:column;justify-content:space-between;box-sizing:border-box;width:100%;height:100%;overflow:hidden;padding:clamp(9px,3.2cqw,15px);color:#fff;border-radius:inherit;text-shadow:0 1px 6px rgba(30,34,30,.35);box-shadow:0 18px 40px -34px rgba(30,34,30,.6);background:transparent}
.tpx-bg,.mwx-bg{position:absolute;inset:0;pointer-events:none}
.tpx-veil,.mwx-veil{position:absolute;inset:0;pointer-events:none}
.tpx-bg{background-size:cover;background-position:center;background-repeat:no-repeat}
.tpx-copy{position:relative;z-index:1;display:flex;flex-direction:column;align-items:center;gap:clamp(2px,1.2cqh,6px);padding-top:clamp(6px,3cqh,14px);font-size:clamp(5px,2.5cqw,9px);letter-spacing:.06em;text-align:center}
.tpx-row{position:relative;z-index:1;display:flex;align-items:center;gap:clamp(5px,2.4cqw,11px);padding-top:clamp(4px,1.6cqh,8px);border-top:1px solid rgba(255,255,255,.55);font-size:clamp(5px,2.6cqw,10px);letter-spacing:.08em;white-space:nowrap}
.tpx-row span + span{padding-left:clamp(5px,2.4cqw,11px);border-left:1px solid rgba(255,255,255,.45)}
.tpx-row .tpx-time{font-size:clamp(8px,4.4cqw,17px);font-weight:600;letter-spacing:.01em;font-variant-numeric:tabular-nums}

/* ============ ins 简约时间天气 ============ */
.mwx{position:relative;display:flex;flex-direction:column;justify-content:space-between;box-sizing:border-box;width:100%;height:100%;overflow:hidden;padding:clamp(9px,3.4cqw,16px);color:#fff;border-radius:inherit;text-shadow:0 1px 8px rgba(20,24,30,.45);background:linear-gradient(158deg,#a7b2bd 0%,#6d7b88 52%,#3f4a56 100%)}
.mwx-bg{background-size:cover;background-position:center;background-repeat:no-repeat}
.mwx-top{position:relative;z-index:1;display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.mwx-top em{font-family:Georgia,'Times New Roman',serif;font-size:clamp(7px,3.6cqw,15px);font-style:italic;letter-spacing:.02em}
.mwx-top b{font-size:clamp(7px,3.4cqw,14px);font-weight:500}
.mwx-time{align-self:center;position:relative;z-index:1;margin:0;font-size:min(10.4cqw,12.6cqh);font-weight:500;letter-spacing:-.01em;line-height:1;font-variant-numeric:tabular-nums}
.mwx-bottom{position:relative;z-index:1;display:flex;align-items:flex-end;justify-content:space-between;font-size:clamp(5px,2.5cqw,9px);letter-spacing:.06em}
.mwx-weather{display:flex;align-items:center;gap:clamp(2px,1cqw,4px)}
.mwx-weather svg{width:clamp(7px,3.2cqw,13px);height:clamp(7px,3.2cqw,13px)}
.mwx-weather em{font-style:normal;opacity:.85}
.mwx-date{letter-spacing:.08em}
.extra-widget:not(.is-static) .wkx-ava,.extra-widget:not(.is-static) .wks-ava,.extra-widget:not(.is-static) .phx-photo{cursor:pointer}

@keyframes xw-spin{to{transform:rotate(360deg)}}
@container (max-height:122px){.vtw-lyric span:not(.on){display:none}.vtw-lyric span.on{font-size:clamp(7px,4.4cqh,10px)}}
@media(prefers-reduced-motion:reduce){.vtw-disc.spinning,.vsw-disc.spinning,.dsq-disc.spinning{animation:none!important}}
</style>


