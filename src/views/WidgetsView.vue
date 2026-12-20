<script setup>
import { computed, ref } from 'vue'
import GenericWidgetCard from '../components/GenericWidgetCard.vue'
import MusicWidgetCard from '../components/MusicWidgetCard.vue'
import PhotoCarouselCard from '../components/PhotoCarouselCard.vue'
import WidgetPreviewCard from '../components/WidgetPreviewCard.vue'
import { musicSettings } from '../music-player'
import { saveSettingsNow, settings } from '../settings'
import { getAllMemorials } from '../anniversary-store'
import { go } from '../store'
import { wishlistState } from '../wishlist'
import {
  WIDGET_CATALOG,
  WIDGET_CATEGORIES,
  WIDGET_BY_ID,
  EXTRA_WIDGET_SCHEMA,
  addWidget,
  beginWidgetPlacement,
  isWidgetAdded,
  removeWidget,
  setWidgetPage,
  setWidgetRounding,
  setWidgetSize,
  toggleWidget,
  updateWidgetConfig,
  widgetConfig,
  widgetPage,
  widgetPlacement,
  widgetRadius,
  widgetRounding,
  widgetSize,
  widgetState,
} from '../widgets-store'
import { cropImage } from '../image-crop'
import { imageFileToDataUrl } from '../image-utils'
import { addPhoto, listAlbumCollections, listPhotos } from '../album-store'
import { clearHabitManualRange, scanHabitHistory, setHabitManualRange } from '../habit-store'
import { latestStickyNotes } from '../sticky-store'
import { setWeatherCity, weatherSettings, weatherState } from '../weather-store'

const activeTab = ref('my')
const editorOpen = ref(false)
const editingId = ref('')
const targetPage = ref(0)
const notice = ref('')
const habitBackfillStart = ref(localDayKey())
const habitBackfillEnd = ref(localDayKey())
const habitBackfillLevel = ref(2)
const albumPickerOpen = ref(false)
const albumPhotos = ref([])
const albumCollections = ref([])
const albumPickerSelected = ref([])
const albumPickerLoading = ref(false)
const albumPickerBusy = ref(false)
const albumPickerNotice = ref('')
const albumPickerTarget = ref(null)

const installed = computed(() => (settings.homeLayout || []).filter((item) => WIDGET_BY_ID[item.id]))
const installedIds = computed(() => new Set(installed.value.map((item) => item.id)))
const groups = computed(() => WIDGET_CATEGORIES.map((category) => ({
  ...category,
  widgets: WIDGET_CATALOG.filter((widget) => widget.category === category.id),
})))
const editingWidget = computed(() => WIDGET_BY_ID[editingId.value] || null)
const editorConfig = computed(() => widgetConfig(editingId.value))
const anniversaryOptions = computed(() => getAllMemorials().map((item) => ({
  id: item.id,
  label: `${item.name}${item.date ? ` · ${item.date}` : ' · 未设置日期'}`,
  isMain: item.isMain,
})))
const albumPickerMultiple = computed(() => editingId.value === 'photo-carousel-card')
const albumPickerTitle = computed(() => albumPickerTarget.value?.label ? `为「${albumPickerTarget.value.label}」选择照片` : '从相册管理照片')
const POLAROID_RATIOS = ['1:1', '3:4', '4:3', '16:9', '9:16']
const albumPickerPhotos = computed(() => [...albumPhotos.value].sort((a, b) => Number(b.id) - Number(a.id)))
const albumPickerPhotoCount = computed(() => albumPickerSelected.value.length)
const editorSize = computed(() => {
  const size = widgetSize(editingId.value)
  return `${size.w}x${size.h}`
})
const editorPage = computed(() => widgetPage(editingId.value))
const editorTargetPage = computed(() => isWidgetAdded(editingId.value) ? editorPage.value : targetPage.value)
const editorRounding = computed(() => widgetRounding(editingId.value))
const radiusLocked = computed(() => ['photo-mini-widget', 'polaroid-widget'].includes(editingId.value))
const STICKY_LINKED_WIDGETS = new Set(['daily-note-mini', 'daily-note-wide', 'daily-note-large', 'memo-mini-widget', 'memo-wide-widget'])
const isStickyLinkedWidget = computed(() => STICKY_LINKED_WIDGETS.has(editingId.value))
const stickyNoteChoices = computed(() => latestStickyNotes.value.map((note) => {
  const firstLine = String(note.text || '').split('\n').map((line) => line.trim()).find(Boolean) || '空白便签'
  return {
    id: note.id,
    label: `${note.pinned ? '置顶 · ' : ''}${note.tag || 'daily'} · ${firstLine.slice(0, 18)}`,
  }
}))
const editorFields = computed(() => {
  const fields = EXTRA_WIDGET_SCHEMA[editingId.value] || []
  return fields.filter((field) => {
    if (!field.showWhen) return true
    return String(editorConfig.value[field.showWhen.key] ?? '') === String(field.showWhen.value ?? '')
  })
})
const editorSource = computed(() => {
  const id = editingId.value
  if (id.startsWith('music-')) return { label: '去音乐 APP 管理歌曲与封面', page: 'music' }
  if (id === 'ledger-widget') return { label: '打开记账', page: 'accounting' }
  if (id === 'moments-widget') return { label: '打开朋友圈查看与发布', page: 'moments' }
  return null
})
const installedByPage = computed(() => {
  const pages = new Set([0, 1, 2, ...installed.value.map((item) => Math.max(0, Math.floor(Number(item.page) || 0)))])
  return [...pages].sort((a, b) => a - b).map((page) => ({
    page,
    widgets: installed.value.filter((item) => Math.max(0, Math.floor(Number(item.page) || 0)) === page),
  }))
})

function localDayKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
function applyHabitBackfill() {
  if (!habitBackfillStart.value || !habitBackfillEnd.value || habitBackfillStart.value > habitBackfillEnd.value) {
    notify('请选择正确的补录日期范围')
    return
  }
  const count = setHabitManualRange(habitBackfillStart.value, habitBackfillEnd.value, habitBackfillLevel.value)
  notify(`已补录 ${count} 天的历史热力`)
}
function clearHabitBackfillRange() {
  if (!habitBackfillStart.value || !habitBackfillEnd.value || habitBackfillStart.value > habitBackfillEnd.value) {
    notify('请选择正确的日期范围')
    return
  }
  const count = clearHabitManualRange(habitBackfillStart.value, habitBackfillEnd.value)
  notify(`已清除 ${count} 天的手动补录`)
}
function rescanHabitLocalHistory() {
  scanHabitHistory(true)
  notify('已重新扫描已有本地数据')
}
function notify(text) {
  notice.value = text
  window.clearTimeout(notify.timer)
  notify.timer = window.setTimeout(() => { if (notice.value === text) notice.value = '' }, 2200)
}
function openEditor(id) {
  if (!WIDGET_BY_ID[id]) return
  if (!isWidgetAdded(id)) targetPage.value = 0
  editingId.value = id
  editorOpen.value = true
}
function addAndEdit(id) {
  openEditor(id)
}
function confirmEditor() {
  const id = editingId.value
  if (!id) return
  saveSettingsNow()
  if (isWidgetAdded(id)) {
    editorOpen.value = false
    notify('组件设置已保存')
    return
  }
  if (!addWidget(id, targetPage.value)) return
  beginWidgetPlacement(id, true)
  editorOpen.value = false
  notify(`已添加组件到第 ${targetPage.value + 1} 页，请在主页拖动并确认位置`)
  go('home')
}
function toggleRounded(event) {
  setWidgetRounding(editingId.value, { enabled: event.target.checked })
}
function updateRadius(event) {
  setWidgetRounding(editingId.value, { radius: Number(event.target.value) })
}
function updateSizePart(axis, event) {
  const size = widgetSize(editingId.value)
  setWidgetSize(editingId.value, {
    ...size,
    [axis]: Number(event.target.value),
  })
}
function setEditorPage(page) {
  const nextPage = Math.max(0, Math.floor(Number(page) || 0))
  if (isWidgetAdded(editingId.value)) setWidgetPage(editingId.value, nextPage)
  else targetPage.value = nextPage
}
function changePage(event) {
  setEditorPage(Number(event.target.value) - 1)
}
function changePageBy(delta) {
  setEditorPage(editorTargetPage.value + Number(delta))
}
function changeConfig(patch) {
  updateWidgetConfig(editingId.value, patch)
}
function setEditorMemorial(event) {
  const value = String(event.target.value || '')
  changeConfig({ memorialId: value === '__legacy__' ? '' : value })
}
function deleteEditing() {
  if (!editingId.value) return
  removeWidget(editingId.value)
  editorOpen.value = false
  notify('已从主页移除')
}
function toggleInstalled(id) {
  if (isWidgetAdded(id)) {
    removeWidget(id)
    notify('已停用并移出主页')
  } else {
    addWidget(id)
    notify('已添加到主页')
  }
}
function sizeLabel(id) {
  const size = widgetSize(id)
  return `${size.w} × ${size.h}`
}
function openSource(id) {
  if (['photo-single-widget', 'photo-carousel-card', 'polaroid-widget'].includes(id)) {
    if (!editorOpen.value || editingId.value !== id) openEditor(id)
    openAlbumPicker()
    return
  }
  if (id.startsWith('photo-')) {
    openEditor(id)
    return
  }
  if (id.startsWith('music-') || id === 'lyrics-widget') {
    go('music')
  } else if (id === 'ledger-widget') {
    go('accounting')
  } else if (id === 'wish-widget') {
    go('wishlist')
  } else if (id === 'sticky-note-widget' || id === 'daily-note-mini' || id === 'daily-note-wide' || id === 'daily-note-large' || id === 'memo-mini-widget' || id === 'memo-wide-widget') {
    go('sticky')
  } else if (id === 'mail-widget') {
    go('mail')
  } else if (id === 'moments-widget') {
    go('moments')
  } else if (['week-calendar-widget', 'month-calendar-widget'].includes(id)) {
    go('journey')
  } else if (id === 'clock-widget' || id === 'time-card' || id === 'link-card') {
    go('worldSense')
  }
}
function albumCollectionName(collectionId = '') {
  const found = albumCollections.value.find((item) => item.id === collectionId)
  if (found) return found.name
  if (collectionId === 'carousel') return '轮播合集'
  return '默认合集'
}

function isAlbumPickerSelected(photo) {
  const id = String(typeof photo === 'object' ? photo?.id : photo)
  return albumPickerSelected.value.includes(id)
}

async function loadAlbumPickerPhotos() {
  albumPickerLoading.value = true
  try {
    const [photos, collections] = await Promise.all([listPhotos(), Promise.resolve(listAlbumCollections())])
    albumPhotos.value = photos
    albumCollections.value = collections
  } catch {
    albumPhotos.value = []
    albumPickerNotice.value = '读取相册 APP 照片失败，请稍后再试'
  } finally {
    albumPickerLoading.value = false
  }
}

async function openAlbumPicker(target = null) {
  const normalizedTarget = target && typeof target === 'object' && target.key
    ? {
        scope: target.scope === 'settings' ? 'settings' : 'widget',
        key: String(target.key),
        label: String(target.label || ''),
      }
    : null
  const specialWidget = ['photo-single-widget', 'photo-carousel-card', 'polaroid-widget'].includes(editingId.value)
  if (!normalizedTarget && !specialWidget) return
  albumPickerTarget.value = normalizedTarget
  albumPickerOpen.value = true
  albumPickerNotice.value = ''
  await loadAlbumPickerPhotos()
  const photos = albumPhotos.value
  const validIds = new Set(photos.map((photo) => String(photo.id)))
  if (normalizedTarget) {
    const current = normalizedTarget.scope === 'settings'
      ? settings[normalizedTarget.key]
      : editorConfig.value[normalizedTarget.key]
    const matched = photos.find((photo) => String(photo.src || '') === String(current || ''))
    albumPickerSelected.value = matched ? [String(matched.id)] : []
    return
  }
  if (editingId.value === 'photo-single-widget' || editingId.value === 'polaroid-widget') {
    const wanted = String(editorConfig.value.photoId || '')
    if (wanted && validIds.has(wanted)) {
      albumPickerSelected.value = [wanted]
    } else {
      const carousel = photos.filter((photo) => photo.collectionId === 'carousel')
      const index = Math.max(0, Number(editorConfig.value.photoIndex) || 0) % Math.max(1, carousel.length)
      albumPickerSelected.value = carousel[index] ? [String(carousel[index].id)] : []
    }
    return
  }
  const configured = Array.isArray(editorConfig.value.photoIds)
    ? editorConfig.value.photoIds.map((id) => String(id)).filter((id) => validIds.has(id))
    : []
  albumPickerSelected.value = configured.length
    ? configured
    : photos.filter((photo) => photo.collectionId === 'carousel').map((photo) => String(photo.id))
}

function closeAlbumPicker() {
  albumPickerOpen.value = false
  albumPickerNotice.value = ''
  albumPickerTarget.value = null
}

function toggleAlbumPhoto(photo) {
  const id = String(photo?.id ?? photo)
  if (!id) return
  if (albumPickerMultiple.value) {
    albumPickerSelected.value = albumPickerSelected.value.includes(id)
      ? albumPickerSelected.value.filter((item) => item !== id)
      : [...albumPickerSelected.value, id]
  } else {
    albumPickerSelected.value = [id]
  }
  albumPickerNotice.value = ''
}

async function pickAlbumDevicePhotos(event) {
  const files = [...(event.target.files || [])]
  event.target.value = ''
  if (!files.length || albumPickerBusy.value) return
  albumPickerBusy.value = true
  albumPickerNotice.value = ''
  const addedIds = []
  try {
    for (const file of files) {
      if (!file.type?.startsWith('image/')) continue
      const src = await imageFileToDataUrl(file, 1600, 0.86)
      if (!src) continue
      const name = file.name.replace(/\.[^.]+$/, '') || '照片'
      const collectionId = editingId.value === 'photo-carousel-card' ? 'carousel' : 'default'
      const id = await addPhoto({ name, src, collectionId })
      const photo = { id, name, src, collectionId, createdAt: Date.now() }
      albumPhotos.value = [...albumPhotos.value, photo]
      addedIds.push(String(id))
    }
    if (!addedIds.length) {
      albumPickerNotice.value = '没有可添加的图片'
      return
    }
    if (albumPickerMultiple.value) {
      albumPickerSelected.value = [...new Set([...albumPickerSelected.value, ...addedIds])]
    } else {
      albumPickerSelected.value = [addedIds[0]]
    }
    albumPickerNotice.value = `已从系统相册上传 ${addedIds.length} 张照片`
  } catch {
    albumPickerNotice.value = '图片添加失败，请换一张试试'
  } finally {
    albumPickerBusy.value = false
  }
}

function confirmAlbumPicker() {
  if (!albumPickerSelected.value.length) {
    albumPickerNotice.value = '请先选择一张照片'
    return
  }
  if (albumPickerTarget.value) {
    const target = albumPickerTarget.value
    const selected = albumPhotos.value.find((photo) => String(photo.id) === String(albumPickerSelected.value[0]))
    if (!selected?.src) {
      albumPickerNotice.value = '没有找到所选照片，请重新选择'
      return
    }
    if (target.scope === 'settings') settings[target.key] = selected.src
    else changeConfig({ [target.key]: selected.src })
    closeAlbumPicker()
    notify('照片已应用到组件')
    return
  }
  if (editingId.value === 'photo-single-widget' || editingId.value === 'polaroid-widget') {
    changeConfig({ photoId: albumPickerSelected.value[0], photoIndex: 0 })
  } else if (editingId.value === 'photo-carousel-card') {
    changeConfig({ photoIds: [...albumPickerSelected.value] })
  }
  closeAlbumPicker()
  notify('照片已应用到组件')
}

function squareCrop(title = '裁剪照片', shape = 'rect') {
  return { title, shape, lockAspect: true, aspectRatio: 1, maxSide: 1000, quality: 0.86 }
}
function portraitCrop(title = '裁剪照片', aspectRatio = 4 / 5) {
  return { title, lockAspect: true, aspectRatio, maxSide: 1200, quality: 0.86 }
}
function wideCrop(title = '裁剪照片', aspectRatio = 16 / 9) {
  return { title, lockAspect: true, aspectRatio, maxSide: 1600, quality: 0.86 }
}
function widgetImageCrop(id, key) {
  if (key === 'avatar1' || key === 'avatar2') return squareCrop('裁剪头像', 'circle')
  if (key === 'background' && ['clock-widget', 'countdown-widget', 'clock-note-widget', 'clock-mini-widget', 'clock-calendar-wide', 'clock-calendar-large', 'time-panel-widget', 'minimal-weather-time-widget', 'couple-days-widget'].includes(id)) {
    return wideCrop('裁剪背景图片', 2)
  }
  if ((id === 'daily-note-mini' || id === 'daily-note-wide' || id === 'daily-note-large') && key === 'photo') {
    return squareCrop('裁剪日常便条头像', 'circle')
  }
  if (id === 'photo-mini-widget') return squareCrop('裁剪照片小卡')
  if (id === 'photo-trio-wide') return portraitCrop('裁剪三格照片')
  if (id === 'couple-album-widget') return portraitCrop('裁剪相册照片', 3 / 4)
  if (id === 'memo-mini-widget' || id === 'memo-wide-widget') return squareCrop('裁剪便签照片')
  if (id === 'photo-calendar-widget') return portraitCrop('裁剪照片', 3 / 4)
  if (id === 'week-avatar-widget' || id === 'week-strip-widget') return squareCrop('裁剪头像', 'circle')
  if (id === 'photo-halfmonth-widget') return squareCrop('裁剪照片')
  if (id === 'time-panel-widget' || id === 'minimal-weather-time-widget') return wideCrop('裁剪背景图片', 2)
  if (id === 'days-photo-widget' || id === 'couple-snow-widget') {
    return key === 'photo' ? portraitCrop('裁剪背景照片', 4 / 5) : squareCrop('裁剪头像', 'circle')
  }
  if (key === 'cover') return squareCrop('裁剪播放器图片')
  return { title: '裁剪照片', lockAspect: false, maxSide: 1400, quality: 0.86 }
}
function settingImageCrop(key) {
  if (key === 'anniversaryAvatarA' || key === 'anniversaryAvatarB') return squareCrop('裁剪纪念日头像', 'circle')
  if (key === 'timeCardBackground') return wideCrop('裁剪时差背景图片', 2)
  return wideCrop('裁剪背景图片', 16 / 9)
}
function isCircleImage(id, key) {
  return widgetImageCrop(id, key).shape === 'circle'
}
async function pickSettingImage(event, key) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  try {
    const dataUrl = await cropImage(file, settingImageCrop(key))
    if (dataUrl) settings[key] = dataUrl
  } catch {
    notify('图片读取失败，换一张试试')
  }
}
function clearSettingImage(key) {
  settings[key] = ''
}
function setColor(key, value) {
  settings[key] = value
}
function changeWeatherCity(value) {
  const city = String(value || '').trim()
  setWeatherCity(city).then(() => {
    if (weatherState.error) notify(weatherState.error)
    else notify(city ? `天气城市已设为「${city}」` : '天气已改为自动定位')
  }).catch(() => notify('天气城市设置失败'))
}
async function pickWidgetImage(event, key) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  try {
    const dataUrl = await cropImage(file, widgetImageCrop(editingId.value, key))
    if (dataUrl) changeConfig({ [key]: dataUrl })
  } catch {
    notify('图片读取失败，换一张试试')
  }
}
function clearWidgetImage(key) {
  changeConfig({ [key]: '' })
}
function fieldValue(field) {
  const value = editorConfig.value[field.key]
  return value === undefined || value === null ? '' : value
}
function fieldSelect(event, field) {
  const raw = event.target.value
  changeConfig({ [field.key]: field.type === 'select' && field.options?.some((option) => typeof option.value === 'number') ? Number(raw) : raw })
}
</script><template>
  <section class="widgets-app">
    <header class="widgets-hero">
      <div>
        <span class="widgets-eyebrow">WIDGETS</span>
        <h1>小组件</h1>
        <p>统一管理主页卡片、尺寸、颜色、数据来源和位置。</p>
      </div>
      <button type="button" class="widgets-home-btn" @click="go('home')">主页</button>
    </header>

    <nav class="widgets-tabs">
      <button v-for="tab in [['my','我的组件'],['library','组件库'],['layout','主页布局']]" :key="tab[0]" type="button" :class="{ on: activeTab === tab[0] }" @click="activeTab = tab[0]">{{ tab[1] }}</button>
    </nav>

    <div v-if="notice" class="widgets-notice">{{ notice }}</div>

    <main v-if="activeTab === 'my'" class="widgets-panel">
      <div v-if="installed.length" class="widgets-list">
        <article v-for="item in installed" :key="item.id" class="widget-card-row">
          <span class="widget-row-icon">{{ WIDGET_BY_ID[item.id].icon }}</span>
          <button type="button" class="widget-row-main" @click="openEditor(item.id)">
            <strong>{{ WIDGET_BY_ID[item.id].label }}</strong>
            <small>第 {{ Number(item.page) + 1 }} 页 · {{ sizeLabel(item.id) }}</small>
          </button>
          <button type="button" class="widget-row-action" @click="openSource(item.id)">内容</button>
          <button type="button" class="widget-row-action" @click="toggleInstalled(item.id)">停用</button>
          <button type="button" class="widget-row-action primary" @click="openEditor(item.id)">编辑</button>
        </article>
      </div>
      <div v-else class="widgets-empty">还没有组件。去「组件库」添加一个。</div>
    </main>

    <main v-else-if="activeTab === 'library'" class="widgets-panel">
      <section v-for="group in groups" :key="group.id" class="widget-library-group">
        <header><strong>{{ group.label }}</strong><small>{{ group.widgets.length }} 种</small></header>
        <div class="widget-library-grid">
          <article v-for="item in group.widgets" :key="item.id" class="widget-library-card" @click="openEditor(item.id)">
            <div class="widget-library-preview"><WidgetPreviewCard :id="item.id" /></div>
            <div class="widget-library-meta"><strong>{{ item.label }}</strong><small>{{ item.description }}</small></div>
            <span class="widget-library-size">{{ item.w }}×{{ item.h }}</span>
            <button type="button" :class="{ added: installedIds.has(item.id) }" @click.stop="installedIds.has(item.id) ? openEditor(item.id) : addAndEdit(item.id)">
              {{ installedIds.has(item.id) ? '编辑' : '详情添加' }}
            </button>
          </article>
        </div>
      </section>
    </main>

    <main v-else class="widgets-panel">
      <p class="widgets-layout-hint">每个组件可独立选择所在主页和尺寸。位置冲突时主页会自动寻找最近空位。</p>
      <section v-for="page in installedByPage" :key="page.page" class="widget-layout-page">
        <header>第 {{ page.page + 1 }} 页 <small>{{ page.widgets.length }} 个组件</small></header>
        <button v-for="item in page.widgets" :key="item.id" type="button" class="widget-layout-row" @click="openEditor(item.id)">
          <span>{{ WIDGET_BY_ID[item.id].icon }}</span>
          <strong>{{ WIDGET_BY_ID[item.id].label }}</strong>
          <small>{{ sizeLabel(item.id) }}</small>
          <em>编辑 ›</em>
        </button>
        <div v-if="!page.widgets.length" class="widget-layout-empty">这一页还没有组件</div>
      </section>
    </main>

    <Teleport to=".echoes-app-shell">
    <transition name="widget-pop">
      <div v-if="editorOpen && editingWidget" class="widget-modal-layer" @click.self="editorOpen = false">
        <div class="widget-editor">
          <header>
            <div><span>编辑组件</span><strong>{{ editingWidget.label }}</strong></div>
            <button type="button" @click="editorOpen = false">×</button>
          </header>

          <div class="widget-editor-preview">
            <WidgetPreviewCard :id="editingId" fit />
          </div>

          <div class="widget-editor-body">
            <div class="widget-form-row"><span>所在页面</span><span class="widget-page-control"><button type="button" aria-label="上一页" @click="changePageBy(-1)">−</button><input :value="editorTargetPage + 1" type="number" min="1" step="1" @change="changePage" /><button type="button" aria-label="下一页" @click="changePageBy(1)">+</button></span></div>
            <div class="widget-form-row widget-size-row"><span>组件尺寸</span><span class="widget-size-control"><label>宽 <input :value="widgetSize(editingId).w" type="range" min="1" max="4" step="1" @input="updateSizePart('w', $event)" /><b>{{ widgetSize(editingId).w }}</b></label><label>高 <input :value="widgetSize(editingId).h" type="range" min="1" max="8" step="1" @input="updateSizePart('h', $event)" /><b>{{ widgetSize(editingId).h }}</b></label></span></div>
            <p class="widget-form-note">拖动滑块即时调整，宽 1～4 格，高 1～8 格。</p>
            <template v-if="!radiusLocked">
              <label class="widget-form-row"><span>使用圆角</span><input :checked="editorRounding.enabled" type="checkbox" @change="toggleRounded" /></label>
              <label v-if="editorRounding.enabled" class="widget-form-row"><span>圆角角度</span><span class="widget-radius-control"><input :value="editorRounding.radius" type="range" min="1" max="40" step="1" @input="updateRadius" /><b>{{ editorRounding.radius }}px</b></span></label>
            </template>
            <p v-else class="widget-form-note">照片小卡的圆角是固定的，不提供调整。</p>

            <template v-if="editingId === 'anniversary-card'">
              <label class="widget-form-row"><span>显示哪个纪念日</span><select :value="editorConfig.memorialId || 'main'" @change="changeConfig({ memorialId: $event.target.value })"><option v-for="item in anniversaryOptions" :key="item.id" :value="item.id">{{ item.label }}</option></select></label>
              <label class="widget-form-row"><span>卡片颜色</span><input v-model="settings.anniversaryCardColor" type="color" /></label>
              <label class="widget-form-row"><span>卡片文字颜色</span><input v-model="settings.anniversaryCardTextColor" type="color" /></label>
              <label class="widget-form-row"><span>文字颜色</span><input v-model="settings.anniversaryTextColor" type="color" /></label>
              <label class="widget-form-row"><span>天数颜色</span><input v-model="settings.anniversaryCountColor" type="color" /></label>
              <label class="widget-form-row"><span>显示头像框</span><input v-model="settings.anniversaryShowAvatarFrames" type="checkbox" /></label>
              <div class="widget-form-row widget-image-row"><span>头像一</span><span class="widget-image-control"><label class="widget-image-slot circle"><input type="file" accept="image/*" @change="pickSettingImage($event, 'anniversaryAvatarA')" /><img v-if="settings.anniversaryAvatarA" :src="settings.anniversaryAvatarA" alt="" /><i v-else>＋</i></label><small class="widget-image-tip">{{ settings.anniversaryAvatarA ? '点击预览图可更换' : '点击上传图片' }}</small><button type="button" class="widget-image-pick" @click="openAlbumPicker({ scope: 'settings', key: 'anniversaryAvatarA', label: '头像一' })">从照片 APP 选择</button><button v-if="settings.anniversaryAvatarA" type="button" @click="clearSettingImage('anniversaryAvatarA')">清除</button></span></div>
              <div class="widget-form-row widget-image-row"><span>头像二</span><span class="widget-image-control"><label class="widget-image-slot circle"><input type="file" accept="image/*" @change="pickSettingImage($event, 'anniversaryAvatarB')" /><img v-if="settings.anniversaryAvatarB" :src="settings.anniversaryAvatarB" alt="" /><i v-else>＋</i></label><small class="widget-image-tip">{{ settings.anniversaryAvatarB ? '点击预览图可更换' : '点击上传图片' }}</small><button type="button" class="widget-image-pick" @click="openAlbumPicker({ scope: 'settings', key: 'anniversaryAvatarB', label: '头像二' })">从照片 APP 选择</button><button v-if="settings.anniversaryAvatarB" type="button" @click="clearSettingImage('anniversaryAvatarB')">清除</button></span></div>
              <div class="widget-form-row widget-image-row"><span>背景图片</span><span class="widget-image-control"><label class="widget-image-slot wide"><input type="file" accept="image/*" @change="pickSettingImage($event, 'anniversaryBackground')" /><img v-if="settings.anniversaryBackground" :src="settings.anniversaryBackground" alt="" /><i v-else>＋</i></label><small class="widget-image-tip">{{ settings.anniversaryBackground ? '点击预览图可更换' : '点击上传图片' }}</small><button type="button" class="widget-image-pick" @click="openAlbumPicker({ scope: 'settings', key: 'anniversaryBackground', label: '背景图片' })">从照片 APP 选择</button><button v-if="settings.anniversaryBackground" type="button" @click="clearSettingImage('anniversaryBackground')">清除</button></span></div>
              <label v-if="settings.anniversaryBackground" class="widget-form-row"><span>背景不透明度</span><input v-model.number="settings.anniversaryBackgroundOpacity" type="range" min="0" max="100" /></label>
            </template>
            <template v-else-if="editingId === 'time-card'">
              <label class="widget-form-row"><span>卡片颜色</span><input v-model="settings.timeCardColor" type="color" /></label>
              <label class="widget-form-row"><span>文字颜色</span><input v-model="settings.timeCardTextColor" type="color" /></label>
              <div class="widget-form-row widget-image-row">
                <span>背景图片</span>
                <span class="widget-image-control">
                  <label class="widget-image-slot wide">
                    <input type="file" accept="image/*" @change="pickSettingImage($event, 'timeCardBackground')" />
                    <img v-if="settings.timeCardBackground" :src="settings.timeCardBackground" alt="" />
                    <i v-else>＋</i>
                  </label>
                  <small class="widget-image-tip">{{ settings.timeCardBackground ? '点击预览图可从系统相册更换' : '点击预览图从系统相册上传' }}</small>
                  <button type="button" class="widget-image-pick" @click="openAlbumPicker({ scope: 'settings', key: 'timeCardBackground', label: '背景图片' })">从照片 APP 选择</button>
                  <button v-if="settings.timeCardBackground" type="button" @click="clearSettingImage('timeCardBackground')">清除</button>
                </span>
              </div>
              <label v-if="settings.timeCardBackground" class="widget-form-row"><span>背景图片不透明度</span><span class="widget-radius-control"><input v-model.number="settings.timeCardBackgroundOpacity" type="range" min="0" max="100" step="1" /><b>{{ settings.timeCardBackgroundOpacity }}%</b></span></label>
            </template>
            <template v-else-if="editingId === 'link-card'">
              <label class="widget-form-row"><span>卡片颜色</span><input v-model="settings.linkStatusCardColor" type="color" /></label>
              <label class="widget-form-row"><span>文字颜色</span><input v-model="settings.linkStatusCardTextColor" type="color" /></label>
            </template>
            <template v-else-if="editingId === 'ta-today-card'">
              <label class="widget-form-row"><span>卡片颜色</span><input v-model="settings.taTodayCardColor" type="color" /></label>
              <label class="widget-form-row"><span>文字颜色</span><input v-model="settings.taTodayCardTextColor" type="color" /></label>
              <label class="widget-form-row"><span>最少字卡</span><input v-model.number="settings.taTodayCardMin" type="number" min="1" max="3" /></label>
              <label class="widget-form-row"><span>最多字卡</span><input v-model.number="settings.taTodayCardMax" type="number" min="1" max="3" /></label>
            </template>
            <template v-else-if="editingId === 'photo-carousel-card'">
              <label class="widget-form-row"><span>切换间隔</span><input v-model.number="settings.photoCarouselSpeed" type="range" min="1" max="20" step="0.5" /></label>
              <label class="widget-form-row"><span>照片大小</span><input v-model.number="settings.photoCarouselPhotoSize" type="range" min="35" max="90" /></label>
              <div class="widget-photo-pick-row">
                <div>
                  <strong>组件照片</strong>
                  <small>{{ editorConfig.photoIds?.length ? `已选择 ${editorConfig.photoIds.length} 张照片` : '未手动选择时使用相册 APP 的轮播合集' }}</small>
                </div>
                <button type="button" class="widget-source-btn" @click="openAlbumPicker">从相册管理照片</button>
              </div>
            </template>
            <template v-else-if="editingId === 'music-widget'">
              <label class="widget-form-row"><span>组件样式</span><select v-model="musicSettings.widgetLayout"><option value="wide">宽卡</option><option value="square">正方形</option></select></label>
              <label class="widget-form-row"><span>封面类型</span><select v-model="musicSettings.widgetCoverMode"><option value="song">歌曲封面</option><option value="playlist">歌单封面</option></select></label>
              <button type="button" class="widget-source-btn" @click="openSource(editingId)">去音乐 APP 管理歌曲</button>
            </template>
            <template v-else-if="editingId === 'wish-widget'">
              <button type="button" class="widget-source-btn" @click="openSource(editingId)">去心愿 APP 管理内容</button>
            </template>
            <template v-else-if="editingId === 'photo-single-widget'">
              <div class="widget-form-row"><span>组件照片</span><strong class="widget-photo-state">{{ editorConfig.photoId ? '已从相册 APP 选择' : '使用相册 APP 的轮播合集' }}</strong></div>
              <label class="widget-form-row"><span>说明文字</span><input :value="editorConfig.caption" type="text" maxlength="40" @input="changeConfig({ caption: $event.target.value })" /></label>
              <div class="widget-photo-pick-row">
                <div>
                  <strong>照片来源</strong>
                  <small>可以选择相册 APP 的照片，也可以从设备的系统相册添加</small>
                </div>
                <button type="button" class="widget-source-btn" @click="openAlbumPicker">从相册管理照片</button>
              </div>
            </template>
            <template v-else-if="editingId === 'polaroid-widget'">
              <label class="widget-form-row"><span>照片比例</span><select :value="editorConfig.ratio || '1:1'" @change="changeConfig({ ratio: $event.target.value })"><option v-for="ratio in POLAROID_RATIOS" :key="ratio" :value="ratio">{{ ratio }}</option></select></label>
              <label class="widget-form-row"><span>边框颜色</span><input type="color" :value="editorConfig.borderColor || '#ffffff'" @input="changeConfig({ borderColor: $event.target.value })" /></label>
              <label class="widget-form-row"><span>显示说明文字</span><input type="checkbox" :checked="editorConfig.showCaption !== false" @change="changeConfig({ showCaption: $event.target.checked })" /></label>
              <label v-if="editorConfig.showCaption !== false" class="widget-form-row"><span>说明文字</span><input :value="editorConfig.caption" type="text" maxlength="40" @input="changeConfig({ caption: $event.target.value })" /></label>
              <label class="widget-form-row"><span>旋转角度</span><span class="widget-radius-control"><input type="range" min="-30" max="30" step="5" :value="Number(editorConfig.rotation) || 0" @input="changeConfig({ rotation: Number($event.target.value) })" /><b>{{ Number(editorConfig.rotation) || 0 }}°</b></span></label>
              <p class="widget-form-note">照片会按所选比例等比缩放；旋转后若超出组件占位范围，会自动缩小到占位框内。</p>
              <div class="widget-photo-pick-row">
                <div>
                  <strong>组件照片</strong>
                  <small>{{ editorConfig.photoId ? '已从相册 APP 选择' : '使用相册 APP 的轮播合集' }}</small>
                </div>
                <button type="button" class="widget-source-btn" @click="openAlbumPicker">从相册管理照片</button>
              </div>
            </template>
            <template v-else-if="editingId === 'clock-widget'">
              <label class="widget-form-row"><span>标题</span><input :value="editorConfig.label" type="text" maxlength="16" @input="changeConfig({ label: $event.target.value })" /></label>
              <label class="widget-form-row"><span>24 小时制</span><input :checked="editorConfig.use24Hour !== false" type="checkbox" @change="changeConfig({ use24Hour: $event.target.checked })" /></label>
              <label class="widget-form-row"><span>显示秒数</span><input :checked="editorConfig.showSeconds !== false" type="checkbox" @change="changeConfig({ showSeconds: $event.target.checked })" /></label>
            </template>
            <template v-else-if="editingId === 'countdown-widget'">
              <label class="widget-form-row"><span>显示哪个纪念日</span><select :value="editorConfig.memorialId || (editorConfig.date ? '__legacy__' : 'main')" @change="setEditorMemorial"><option v-if="editorConfig.date" value="__legacy__">沿用旧倒计时日期</option><option v-for="item in anniversaryOptions" :key="item.id" :value="item.id">{{ item.label }}</option></select></label>
            </template>
            <template v-else-if="editingId === 'mail-widget'">
              <label class="widget-form-row"><span>标题</span><input :value="editorConfig.title" type="text" maxlength="20" @input="changeConfig({ title: $event.target.value })" /></label>
              <label class="widget-form-row"><span>空信箱文字</span><input :value="editorConfig.emptyText" type="text" maxlength="30" @input="changeConfig({ emptyText: $event.target.value })" /></label>
              <button type="button" class="widget-source-btn" @click="openSource(editingId)">去信箱查看来信</button>
            </template>
            <template v-else-if="editingId === 'week-calendar-widget' || editingId === 'month-calendar-widget'">
              <p class="widget-form-note">日期内容来自日历 APP，点击组件可进入日历。</p>
              <button type="button" class="widget-source-btn" @click="openSource(editingId)">打开日历</button>
            </template>
            <template v-else-if="editingId === 'lyrics-widget'">
              <label class="widget-form-row"><span>标题</span><input :value="editorConfig.title" type="text" maxlength="20" @input="changeConfig({ title: $event.target.value })" /></label>
              <button type="button" class="widget-source-btn" @click="openSource(editingId)">打开音乐 APP</button>
            </template>

            <template v-else-if="isStickyLinkedWidget">
              <p class="widget-form-note">{{ editingId.startsWith('memo-') ? '便签 App 里的内容会按行拆成条目，小型显示前 2 行，中型显示前 4 行；也可以在下面选择显示哪一张便签。' : '气泡里的文字来自便签 APP，可以在下面选择每一格显示哪一张便签。' }}</p>
              <button type="button" class="widget-source-btn" @click="go('sticky')">打开便签 APP 写内容</button>
            </template>

            <template v-else-if="editingId === 'habit-widget'">
              <div class="habit-history-tools">
                <p class="widget-form-note">会自动扫描本站已有的聊天、便签、朋友圈等日期数据，生成历史活跃度估算；也可以手动补录某段日期。</p>
                <div class="habit-history-range">
                  <label>开始<input v-model="habitBackfillStart" type="date" /></label>
                  <label>结束<input v-model="habitBackfillEnd" type="date" /></label>
                </div>
                <div class="habit-history-actions">
                  <label>热度<select v-model.number="habitBackfillLevel"><option :value="1">1 格</option><option :value="2">2 格</option><option :value="3">3 格</option><option :value="4">4 格</option></select></label>
                  <button type="button" class="primary" @click="applyHabitBackfill">补录这段日期</button>
                  <button type="button" @click="clearHabitBackfillRange">清除手动补录</button>
                </div>
                <button type="button" class="widget-source-btn" @click="rescanHabitLocalHistory">重新扫描已有本地数据</button>
              </div>
            </template>

            <template v-if="editorFields.length">
              <template v-for="field in editorFields" :key="field.key">
                <label v-if="field.type === 'text'" class="widget-form-row">
                  <span>{{ field.label }}</span>
                  <input :value="fieldValue(field)" type="text" :maxlength="field.maxlength || 40" @input="changeConfig({ [field.key]: $event.target.value })" />
                </label>
                <label v-else-if="field.type === 'textarea'" class="widget-form-row">
                  <span>{{ field.label }}</span>
                  <textarea :value="fieldValue(field)" :maxlength="field.maxlength || 160" @input="changeConfig({ [field.key]: $event.target.value })"></textarea>
                </label>
                <label v-else-if="field.type === 'select'" class="widget-form-row">
                  <span>{{ field.label }}</span>
                  <select :value="fieldValue(field)" @change="fieldSelect($event, field)">
                    <option v-for="option in field.options" :key="option.value" :value="option.value">{{ option.label }}</option>
                  </select>
                </label>
                <label v-else-if="field.type === 'color'" class="widget-form-row">
                  <span>{{ field.label }}</span>
                  <input type="color" :value="fieldValue(field) || '#171717'" @input="changeConfig({ [field.key]: $event.target.value })" />
                </label>
                <label v-else-if="field.type === 'toggle'" class="widget-form-row">
                  <span>{{ field.label }}</span>
                  <input type="checkbox" :checked="fieldValue(field) !== false" @change="changeConfig({ [field.key]: $event.target.checked })" />
                </label>
                <label v-else-if="field.type === 'range'" class="widget-form-row">
                  <span>{{ field.label }}</span>
                  <span class="widget-radius-control">
                    <input type="range" :min="field.min" :max="field.max" :step="field.step || 1" :value="fieldValue(field)" @input="changeConfig({ [field.key]: Number($event.target.value) })" />
                    <b>{{ fieldValue(field) }}{{ field.suffix || '' }}</b>
                  </span>
                </label>
                <label v-else-if="field.type === 'memorial'" class="widget-form-row">
                  <span>{{ field.label }}</span>
                  <select :value="fieldValue(field) || 'main'" @change="changeConfig({ [field.key]: $event.target.value })">
                    <option v-for="item in anniversaryOptions" :key="item.id" :value="item.id">{{ item.label }}</option>
                  </select>
                </label>
                <label v-else-if="field.type === 'stickyNote'" class="widget-form-row">
                  <span>{{ field.label }}</span>
                  <select :value="fieldValue(field) || ''" @change="changeConfig({ [field.key]: $event.target.value })">
                    <option value="">自动（最新便签）</option>
                    <option v-for="note in stickyNoteChoices" :key="note.id" :value="note.id">{{ note.label }}</option>
                  </select>
                </label>
                <div v-else-if="field.type === 'weatherCity'" class="widget-form-row widget-weather-city-row">
                  <span>{{ field.label }}</span>
                  <span class="weather-city-control">
                    <input type="text" :value="weatherSettings.city" maxlength="30" placeholder="留空 = 自动定位；请直接输入城市名，如 济南" @change="changeWeatherCity($event.target.value)" @keydown.enter.prevent="$event.target.blur()" />
                    <button v-if="weatherSettings.city" type="button" @click="changeWeatherCity('')">自动定位</button>
                  </span>
                  <small class="weather-city-note">直接手动输入城市名即可；留空则按设备/IP 自动定位。</small>
                </div>
                <div v-else-if="field.type === 'image'" class="widget-form-row widget-image-row">
                  <span>{{ field.label }}</span>
                  <span class="widget-image-control">
                    <label class="widget-image-slot" :class="{ circle: isCircleImage(editingId, field.key), wide: !isCircleImage(editingId, field.key) }">
                      <input type="file" accept="image/*" @change="pickWidgetImage($event, field.key)" />
                      <img v-if="fieldValue(field)" :src="fieldValue(field)" alt="" />
                      <i v-else>＋</i>
                    </label>
                    <small class="widget-image-tip">{{ fieldValue(field) ? '点击预览图可从系统相册更换' : '点击预览图从系统相册上传' }}</small>
                    <button type="button" class="widget-image-pick" @click="openAlbumPicker({ scope: 'widget', key: field.key, label: field.label })">从照片 APP 选择</button>
                    <button v-if="fieldValue(field)" type="button" @click="clearWidgetImage(field.key)">清除</button>
                  </span>
                </div>
                <p v-if="field.note" class="widget-form-note widget-field-note">{{ field.note }}</p>
              </template>
              <button v-if="editorSource" type="button" class="widget-source-btn" @click="openSource(editingId)">{{ editorSource.label }}</button>
            </template>
          </div>

          <footer>
            <button type="button" class="danger" @click="deleteEditing">从主页移除</button>
            <button type="button" class="primary" @click="confirmEditor">{{ installedIds.has(editingId) ? '保存并完成' : '确认添加并定位' }}</button>
          </footer>
        </div>
      </div>
    </transition>

    <transition name="widget-pop">
      <div v-if="albumPickerOpen" class="album-picker-layer" @click.self="closeAlbumPicker">
        <section class="album-picker-card" role="dialog" aria-modal="true" aria-label="从相册管理照片">
          <header>
            <div><span>PHOTO PICKER</span><strong>{{ albumPickerTitle }}</strong></div>
            <button type="button" aria-label="关闭" @click="closeAlbumPicker">×</button>
          </header>
          <p class="album-picker-note">
            可以从照片 APP 选择已有照片，也可以从系统相册上传新照片。{{ albumPickerMultiple ? '支持多选。' : '点选一张照片。' }}
          </p>
          <div class="album-picker-tools">
            <label class="album-picker-upload">
              <input type="file" accept="image/*" :multiple="albumPickerMultiple" @change="pickAlbumDevicePhotos" />
              <span>{{ albumPickerBusy ? '正在导入…' : '＋ 系统相册上传' }}</span>
            </label>
            <span class="album-picker-count">已选 {{ albumPickerPhotoCount }} 张</span>
          </div>
          <p v-if="albumPickerNotice" class="album-picker-notice">{{ albumPickerNotice }}</p>
          <div v-if="albumPickerLoading" class="album-picker-empty">正在读取相册 APP 的照片…</div>
          <div v-else-if="albumPickerPhotos.length" class="album-picker-grid">
            <button
              v-for="photo in albumPickerPhotos"
              :key="photo.id"
              type="button"
              class="album-picker-item"
              :class="{ selected: isAlbumPickerSelected(photo) }"
              :aria-pressed="isAlbumPickerSelected(photo)"
              @click="toggleAlbumPhoto(photo)"
            >
              <img :src="photo.src" :alt="photo.name || '相册照片'" />
              <span class="album-picker-check">{{ isAlbumPickerSelected(photo) ? '✓' : '' }}</span>
              <small>{{ albumCollectionName(photo.collectionId) }}</small>
            </button>
          </div>
          <div v-else class="album-picker-empty">相册 APP 里还没有照片，可以从设备相册添加。</div>
          <footer class="album-picker-actions">
            <button type="button" @click="closeAlbumPicker">取消</button>
            <button type="button" class="primary" :disabled="albumPickerBusy || !albumPickerSelected.length" @click="confirmAlbumPicker">使用所选照片</button>
          </footer>
        </section>
      </div>
    </transition>
    </Teleport>
  </section>
</template><style scoped>
.widgets-app{position:relative;max-width:820px;margin:0 auto;padding:0 14px 100px;color:var(--theme-text)}
.widgets-hero{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;padding:14px 4px 10px}.widgets-eyebrow{font-size:9px;letter-spacing:.24em;color:var(--theme-muted)}.widgets-hero h1{margin:3px 0;font-size:27px;line-height:1.1;color:var(--theme-text-strong)}.widgets-hero p{margin:0;color:var(--theme-muted);font-size:10px}.widgets-home-btn,.widgets-tabs button,.widget-row-action,.widget-library-card button,.widget-source-btn,.widget-editor footer button{border:1px solid var(--theme-border-soft);background:var(--theme-soft);color:var(--theme-text);font:inherit;cursor:pointer}.widgets-home-btn{min-height:34px;padding:0 12px;border-radius:10px;font-size:10px;font-weight:700}
.widgets-tabs{display:flex;border-bottom:1px solid var(--theme-border-soft);overflow:auto}.widgets-tabs button{flex:1;min-width:90px;height:42px;border:0;border-bottom:2px solid transparent;background:none;color:var(--theme-muted);font-size:10.5px;font-weight:600}.widgets-tabs button.on{border-bottom-color:var(--theme-primary);color:var(--theme-text-strong)}
.widgets-notice{margin:9px 0;padding:8px 11px;border-radius:10px;background:var(--theme-soft);color:var(--theme-accent);font-size:10px}.widgets-panel{display:flex;flex-direction:column;gap:12px;padding-top:13px}.widgets-list{display:flex;flex-direction:column;gap:7px}.widget-card-row{display:flex;align-items:center;gap:7px;padding:8px;border:1px solid var(--theme-border-soft);border-radius:13px;background:var(--theme-surface)}.widget-row-icon,.widget-library-icon{width:36px;height:36px;flex:none;display:grid;place-items:center;border-radius:11px;background:var(--theme-soft);color:var(--theme-primary);font-size:17px}.widget-row-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;border:0;background:none;color:var(--theme-text);text-align:left}.widget-row-main strong{font-size:11px}.widget-row-main small{color:var(--theme-muted);font-size:8.5px}.widget-row-action{min-height:28px;padding:0 8px;border-radius:8px;font-size:8.5px}.widget-row-action.primary{border-color:var(--theme-primary);color:var(--theme-primary)}
.widget-library-group{display:flex;flex-direction:column;gap:8px}.widget-library-group>header,.widget-layout-page>header{display:flex;align-items:baseline;justify-content:space-between;padding:10px 2px 0;border-top:1px solid var(--theme-border-soft)}.widget-library-group>header strong,.widget-layout-page>header{font-size:12px}.widget-library-group>header small,.widget-layout-page>header small{color:var(--theme-muted);font-size:8.5px}.widget-library-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.widget-library-card{position:relative;display:grid;grid-template-columns:36px minmax(0,1fr) auto;align-items:center;gap:9px;padding:10px;border:1px solid var(--theme-border-soft);border-radius:14px;background:var(--theme-surface)}.widget-library-card>div{min-width:0;display:flex;flex-direction:column;gap:2px}.widget-library-card strong{font-size:10.5px}.widget-library-card small{display:-webkit-box;overflow:hidden;color:var(--theme-muted);font-size:8px;line-height:1.35;-webkit-line-clamp:2;-webkit-box-orient:vertical}.widget-library-size{color:var(--theme-muted);font-size:8px}.widget-library-card button{grid-column:1/-1;min-height:28px;border-radius:8px;font-size:8.5px}.widget-library-card button.added{color:var(--theme-primary)}
.widgets-layout-hint,.widget-form-note{margin:0;color:var(--theme-muted);font-size:9px;line-height:1.6}.widget-layout-page{display:flex;flex-direction:column;gap:6px}.widget-layout-page>header{padding:13px 2px 5px}.widget-layout-row{display:flex;align-items:center;gap:7px;padding:8px;border:1px solid var(--theme-border-soft);border-radius:11px;background:var(--theme-surface);color:var(--theme-text);text-align:left}.widget-layout-row>span{width:28px;height:28px;display:grid;place-items:center;border-radius:8px;background:var(--theme-soft);color:var(--theme-primary)}.widget-layout-row strong{flex:1;font-size:10px}.widget-layout-row small{color:var(--theme-muted);font-size:8px}.widget-layout-row em{font-style:normal;color:var(--theme-primary);font-size:8px}.widget-layout-empty{padding:12px;border:1px dashed var(--theme-border-soft);border-radius:11px;color:var(--theme-muted);font-size:9px;text-align:center}.widgets-empty{padding:30px 15px;border:1px dashed var(--theme-border-soft);border-radius:14px;color:var(--theme-muted);font-size:10px;text-align:center}
.widget-modal-layer{position:fixed;inset:0;z-index:340;box-sizing:border-box;width:100%;height:100vh;height:100dvh;max-height:100dvh;display:grid;place-items:center;padding:max(8px,env(safe-area-inset-top)) 8px max(8px,env(safe-area-inset-bottom));overflow:hidden;background:rgba(0,0,0,.36);backdrop-filter:blur(5px)}.widget-editor{box-sizing:border-box;width:min(500px,100%);height:min(96%,800px);max-width:100%;max-height:100%;display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid var(--theme-border-soft);border-radius:18px;background:var(--theme-surface);color:var(--theme-text);overflow:hidden}.widget-editor>header{flex:none;display:flex;align-items:center;justify-content:space-between}.widget-editor>header>div{display:flex;flex-direction:column;gap:2px}.widget-editor>header span{color:var(--theme-muted);font-size:8px}.widget-editor>header strong{font-size:14px}.widget-editor>header button{border:0;background:none;color:var(--theme-muted);font-size:19px}.widget-editor-preview{box-sizing:border-box;height:clamp(136px,26dvh,200px);flex:none;padding:16px;border:1px solid var(--theme-border-soft);border-radius:16px;background:var(--theme-soft);overflow:hidden;display:grid;place-items:center}.widget-editor-preview>*{width:auto;height:100%;max-width:calc(100% - 8px);max-height:calc(100% - 8px)}.widget-editor-preview :deep(.widget-preview-card.fit-native){height:calc(100% - 8px);max-width:calc(100% - 8px);margin:0 auto}.widget-generic-preview{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;text-align:center}.widget-generic-preview>span{font-size:32px;color:var(--theme-primary)}.widget-generic-preview strong{font-size:12px}.widget-generic-preview small{max-width:320px;color:var(--theme-muted);font-size:9px}.widget-editor-body{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:12px;padding:2px 5px 14px 2px}.widget-editor-body>*{flex:0 0 auto}.widget-form-row{box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:12px;flex:0 0 auto;min-height:48px;padding:10px 0;border-bottom:1px solid var(--theme-border-soft);font-size:10px}.widget-form-row>span:first-child{flex:1;min-width:0;line-height:1.45}.widget-form-row input[type=text],.widget-form-row input[type=date],.widget-form-row input[type=number],.widget-form-row select,.widget-form-row textarea{box-sizing:border-box;width:min(210px,56%);min-width:0;min-height:36px;padding:8px 10px;border:1px solid var(--theme-border-soft);border-radius:9px;background:var(--theme-soft);color:var(--theme-text);font:inherit;font-size:9.5px}.widget-form-row textarea{min-height:72px;resize:vertical}.widget-form-row input[type=color]{width:44px;height:32px;padding:2px;border:1px solid var(--theme-border-soft);border-radius:8px;background:var(--theme-soft)}.widget-source-btn{min-height:38px;padding:0 12px;border-radius:10px;color:var(--theme-primary);font-size:9.5px;text-align:left}.widget-editor footer{flex:none;display:flex;justify-content:space-between;gap:10px;padding-top:2px}.widget-editor footer button{min-height:40px;padding:0 14px;border-radius:10px;font-size:10px}.widget-editor footer .danger{color:var(--theme-accent-warm)}.widget-editor footer .primary{border-color:var(--theme-primary);background:var(--theme-primary);color:var(--theme-inverse)}.widget-pop-enter-active,.widget-pop-leave-active{transition:opacity .18s ease}.widget-pop-enter-from,.widget-pop-leave-to{opacity:0}
@media(max-width:560px){.widgets-app{padding:0 9px 100px}.widgets-hero h1{font-size:24px}.widget-library-grid{grid-template-columns:1fr}.widget-card-row{flex-wrap:wrap}.widget-row-main{min-width:calc(100% - 48px)}.widget-row-action{flex:1}.widget-form-row{align-items:flex-start;flex-direction:column;gap:10px;padding:12px 0}.widget-form-row input[type=text],.widget-form-row input[type=date],.widget-form-row input[type=number],.widget-form-row select,.widget-form-row textarea{width:100%}.widget-editor .widget-image-row{padding:14px;gap:12px}.widget-editor{width:100%;height:96%;max-width:100%;max-height:none;padding:10px;gap:8px;border-radius:14px}.widget-editor-preview{height:clamp(112px,22dvh,160px);padding:10px}}
.widget-file-actions{display:flex;align-items:center;gap:8px}.widget-file-actions label,.widget-file-actions button{min-height:32px;padding:0 10px;border:1px solid var(--theme-border-soft);border-radius:8px;background:var(--theme-soft);color:var(--theme-text);font-size:9px;display:inline-flex;align-items:center;cursor:pointer}.widget-file-actions input{display:none}.widget-file-actions button{color:var(--theme-accent-warm)}.widget-image-control{display:flex;align-items:center;gap:14px;min-width:0;flex:0 0 auto;flex-wrap:wrap;min-height:68px;padding:2px 0}.widget-image-control>button{min-height:38px;padding:0 14px;border:1px solid var(--theme-border-soft);border-radius:9px;background:var(--theme-soft);color:var(--theme-accent-warm);font:inherit;font-size:9.5px;cursor:pointer}
.widget-image-control>button.widget-image-pick{color:var(--theme-primary);border-color:var(--theme-border);background:var(--theme-surface)}
.widget-weather-city-row{display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;gap:6px;padding:8px 0;border-bottom:1px solid var(--theme-border-soft)}
.widget-weather-city-row>span:first-child{flex:none;color:var(--theme-text);font-weight:700;font-size:10px;line-height:1.5}
.weather-city-control{display:flex;align-items:center;gap:7px;width:100%}
.widget-form-row .weather-city-control input[type=text]{flex:1;width:auto;min-width:0;max-width:none}
.weather-city-control button{flex:none;min-height:34px;padding:0 10px;border:1px solid var(--theme-border);border-radius:8px;background:var(--theme-soft);color:var(--theme-primary);font:inherit;font-size:9px;font-weight:700;cursor:pointer}
.weather-city-note{color:var(--theme-muted);font-size:8.5px;line-height:1.5}.widget-image-tip{flex:1;min-width:110px;color:var(--theme-muted);font-size:9px;line-height:1.55;font-weight:500}.widget-image-slot{position:relative;flex:none;width:80px;height:60px;display:grid;place-items:center;overflow:hidden;border:1px dashed var(--theme-border);border-radius:12px;background:var(--theme-surface);color:var(--theme-muted);cursor:pointer}.widget-image-slot.circle{width:68px;height:68px;border-radius:50%}.widget-image-slot.wide{width:128px;height:72px}.widget-image-slot input{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}.widget-image-slot img{width:100%;height:100%;object-fit:cover;display:block}.widget-image-slot i{font-style:normal;font-size:22px}.widget-image-slot:active{transform:scale(.97)}.widget-image-row{display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;gap:12px;flex:0 0 auto;min-height:132px;padding:14px;margin:0;border:1px solid var(--theme-border-soft);border-radius:12px;background:var(--theme-soft);overflow:visible}.widget-image-row>span:first-child{flex:none;color:var(--theme-text);font-weight:700;font-size:10px;line-height:1.5}.widget-image-row .widget-image-control{width:100%;justify-content:flex-start;padding:0}.widget-library-card{cursor:pointer;grid-template-columns:minmax(0,1fr) auto}.widget-library-preview{grid-column:1/-1;box-sizing:border-box;height:120px;padding:14px;border-radius:13px;overflow:hidden;background:var(--theme-soft);pointer-events:none;display:grid;place-items:center}.widget-library-meta{min-width:0;display:flex;flex-direction:column;gap:3px}.widget-library-meta strong{font-size:10.5px}.widget-library-meta small{display:-webkit-box;overflow:hidden;color:var(--theme-muted);font-size:8px;line-height:1.35;-webkit-line-clamp:2;-webkit-box-orient:vertical}.widget-library-card .widget-library-size{align-self:start}.widget-library-card button{grid-column:1/-1}.widget-radius-control{display:flex;align-items:center;gap:7px;width:min(210px,58%)}.widget-radius-control input{flex:1;min-width:0;accent-color:var(--theme-primary)}.widget-radius-control b{flex:none;width:38px;text-align:right;color:var(--theme-muted);font-size:8.5px}
.widget-field-note{margin-top:-4px;font-size:8px;opacity:.85}.habit-history-tools{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--theme-border-soft);border-radius:11px;background:var(--theme-soft)}.habit-history-tools .widget-form-note{margin:0}.habit-history-range{display:flex;gap:7px}.habit-history-range label{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;color:var(--theme-muted);font-size:8.5px}.habit-history-range input,.habit-history-actions select{box-sizing:border-box;width:100%;min-height:30px;padding:5px 7px;border:1px solid var(--theme-border-soft);border-radius:8px;background:var(--theme-surface);color:var(--theme-text);font:inherit;font-size:9px}.habit-history-actions{display:flex;align-items:flex-end;gap:6px;flex-wrap:wrap}.habit-history-actions label{display:flex;flex-direction:column;gap:4px;color:var(--theme-muted);font-size:8.5px}.habit-history-actions button{min-height:30px;padding:0 9px;border:1px solid var(--theme-border-soft);border-radius:8px;background:var(--theme-surface);color:var(--theme-primary);font:inherit;font-size:8.5px;cursor:pointer}.habit-history-actions button.primary{border-color:var(--theme-primary);background:var(--theme-primary);color:var(--theme-inverse)}@media(max-width:560px){.habit-history-range{flex-direction:column}.habit-history-actions label,.habit-history-actions button{flex:1}}
.widget-page-control{display:flex;align-items:center;gap:5px;width:min(210px,58%)}
.widget-page-control button{width:28px;height:28px;padding:0;border:1px solid var(--theme-border-soft);border-radius:8px;background:var(--theme-soft);color:var(--theme-text);font:inherit;font-size:16px;line-height:1;cursor:pointer}
.widget-page-control input{width:58px!important;min-width:0;text-align:center;appearance:textfield;-moz-appearance:textfield}
.widget-page-control input::-webkit-outer-spin-button,.widget-page-control input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
.widget-size-control{display:flex;align-items:center;gap:8px;width:min(250px,64%)}
.widget-size-control label{display:flex;align-items:center;gap:5px;flex:1;min-width:0;color:var(--theme-muted);font-size:8.5px;white-space:nowrap}
.widget-size-control input{flex:1;min-width:0;accent-color:var(--theme-primary);cursor:pointer}
.widget-size-control b{flex:none;width:15px;text-align:right;color:var(--theme-text);font-size:9px}
@media(max-width:560px){.widget-page-control,.widget-size-control{width:100%}.widget-size-row{align-items:flex-start;flex-direction:column}}

/* 照片组件：从相册 APP 选择 / 从设备相册添加 */
.widget-photo-pick-row{display:flex;align-items:center;justify-content:space-between;gap:12px;box-sizing:border-box;flex:0 0 auto;padding:12px;border:1px solid var(--theme-border-soft);border-radius:12px;background:var(--theme-soft)}
.widget-photo-pick-row>div{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.widget-photo-pick-row strong{color:var(--theme-text);font-size:10px}
.widget-photo-pick-row small{color:var(--theme-muted);font-size:8.5px;line-height:1.5}
.widget-photo-pick-row .widget-source-btn{flex:none;width:auto;min-height:38px;padding:0 13px;text-align:center}
.widget-photo-state{color:var(--theme-primary);font-size:9.5px;font-weight:700;text-align:right}

.album-picker-layer{position:fixed;inset:0;z-index:360;box-sizing:border-box;width:100%;height:100vh;height:100dvh;max-height:100dvh;display:grid;place-items:center;padding:max(8px,env(safe-area-inset-top)) 8px max(8px,env(safe-area-inset-bottom));overflow:hidden;background:rgba(var(--theme-overlay-rgb),.42);backdrop-filter:blur(7px)}
.album-picker-card{box-sizing:border-box;width:min(480px,100%);height:min(92%,760px);max-width:100%;max-height:100%;display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid var(--theme-border-soft);border-radius:18px;background:var(--theme-surface);color:var(--theme-text);overflow:hidden;box-shadow:0 24px 60px rgba(var(--theme-overlay-rgb),.26)}
.album-picker-card>header{flex:none;display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.album-picker-card>header>div{display:flex;flex-direction:column;gap:2px}
.album-picker-card>header span{color:var(--theme-muted);font-size:8px;letter-spacing:.14em}
.album-picker-card>header strong{color:var(--theme-text-strong);font-size:14px}
.album-picker-card>header button{flex:none;width:32px;height:32px;padding:0;border:0;border-radius:0;background:transparent;color:var(--theme-muted);font-size:20px;cursor:pointer}
.album-picker-note{margin:0;color:var(--theme-muted);font-size:9.5px;line-height:1.6}
.album-picker-tools{flex:none;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.album-picker-upload{position:relative;min-height:36px;padding:0 13px;border:1px solid var(--theme-border-soft);border-radius:10px;background:var(--theme-soft);color:var(--theme-primary);font-size:9.5px;font-weight:750;display:inline-flex;align-items:center;cursor:pointer}
.album-picker-upload input{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.album-picker-count{color:var(--theme-muted);font-size:9px}
.album-picker-notice{margin:0;padding:7px 10px;border-radius:9px;background:var(--theme-soft);color:var(--theme-text);font-size:9px;line-height:1.5}
.album-picker-empty{flex:1;min-height:86px;display:grid;place-items:center;padding:18px;border:1px dashed var(--theme-border);border-radius:12px;color:var(--theme-muted);font-size:9.5px;text-align:center}
.album-picker-grid{flex:1;min-height:0;overflow-y:auto;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-content:start;gap:10px;padding:2px 4px 4px 2px}
.album-picker-item{position:relative;aspect-ratio:1;min-width:0;padding:0;overflow:hidden;border:2px solid transparent;border-radius:12px;background:var(--theme-soft);cursor:pointer}
.album-picker-item.selected{border-color:var(--theme-primary)}
.album-picker-item img{width:100%;height:100%;display:block;object-fit:cover}
.album-picker-check{position:absolute;top:6px;right:6px;width:24px;height:24px;display:grid;place-items:center;border:1px solid rgba(255,255,255,.75);border-radius:50%;background:rgba(0,0,0,.32);color:#fff;font-size:11px;font-weight:800}
.album-picker-item.selected .album-picker-check{border-color:var(--theme-primary);background:var(--theme-primary);color:var(--theme-inverse)}
.album-picker-item small{position:absolute;left:6px;right:6px;bottom:6px;padding:3px 6px;overflow:hidden;border-radius:7px;background:rgba(0,0,0,.52);color:#fff;font-size:8px;line-height:1.3;text-overflow:ellipsis;white-space:nowrap}
.album-picker-actions{flex:none;display:flex;justify-content:flex-end;gap:8px}
.album-picker-actions button{min-height:38px;padding:0 14px;border:1px solid var(--theme-border-soft);border-radius:10px;background:var(--theme-soft);color:var(--theme-text);font:inherit;font-size:9.5px;font-weight:750;cursor:pointer}
.album-picker-actions button.primary{border-color:var(--theme-primary);background:var(--theme-primary);color:var(--theme-inverse)}
.album-picker-actions button:disabled{opacity:.45;cursor:not-allowed}
@media(max-width:560px){.widget-photo-pick-row{align-items:stretch;flex-direction:column}.widget-photo-pick-row .widget-source-btn{width:100%}.widget-photo-state{text-align:left}.album-picker-card{padding:12px;gap:8px;border-radius:14px}.album-picker-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.album-picker-actions button{flex:1}}

/* 手机视图：弹窗跟随网站总窗口，而不是浏览器整个视口 */
:global(.view-phone .widget-modal-layer),
:global(.view-phone .album-picker-layer){
  position:absolute;
  inset:0;
  width:100%;
  height:100%;
  max-height:100%;
  padding:8px;
}
@media(max-width:560px){
  :global(.view-phone .widget-modal-layer),
  :global(.view-phone .album-picker-layer){padding:6px}
}
</style>
