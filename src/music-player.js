import { computed, reactive, watch } from 'vue'
import musicData from './data/music.json'
import { chatState, contactById, contactDisplayName, primaryContact, receiveIncomingMessage, sendIncomingText, sendOutgoing, showAppNotice } from './chat'
import { go } from './store'
import { toPlayUrl, fetchSongLyric } from './netease-music'

const LIBRARY_KEY = 'zhengdu_music_library_v1'
const PLAYLISTS_KEY = 'zhengdu_music_playlists_v1'
const FAVORITES_KEY = 'zhengdu_music_favorites_v1'
const TA_FAVORITES_KEY = 'zhengdu_music_ta_favorites_v1'
const HISTORY_KEY = 'zhengdu_music_history_v1'
const MY_HISTORY_KEY = 'zhengdu_music_my_history_v1'
const SETTINGS_KEY = 'zhengdu_music_settings_v1'
const CURRENT_KEY = 'zhengdu_music_current_v1'
const DB_NAME = 'zhengdu_music_files_v1'
const DB_STORE = 'files'
const REQUEST_TIME_KEY = 'zhengdu_music_request_at_v1'
const TA_FAVORITES_BY_KEY = 'zhengdu_music_ta_favorites_by_v1'
const TA_PLAYLISTS_KEY = 'zhengdu_music_ta_playlists_v1'
const INVITES_KEY = 'zhengdu_music_invites_v1'
const LYRIC_QUOTES_KEY = 'zhengdu_music_lyric_quotes_v1'
const LAST_LYRIC_KEY = 'zhengdu_music_last_lyric_at_v1'

const audioFiles = import.meta.glob('./assets/songs/*.wav', {
  eager: true,
  query: '?url',
  import: 'default',
})
const builtinTracks = (musicData.tracks || []).map((track) => {
  const path = Object.keys(audioFiles).find((key) => key.endsWith('/' + track.file))
  return {
    id: `builtin-${track.id}`,
    name: track.title,
    artist: track.artist,
    url: path ? audioFiles[path] : '',
    source: 'builtin',
    duration: 0,
    playlistId: '',
    addedAt: 0,
    mood: track.mood || '',
  }
})

export const MUSIC_MODES = [
  { id: 'order', label: '顺序播放', icon: '☷' },
  { id: 'shuffle', label: '随机播放', icon: '⤨' },
  { id: 'single', label: '单曲循环', icon: '↻¹' },
  { id: 'list', label: '列表循环', icon: '↻' },
]
export const MUSIC_SETTINGS_DEFAULTS = Object.freeze({
  floatEnabled: false,
  floatOpacity: 92,
  requestChance: 5,
  requestChanceRandom: false,
  listenAcceptChance: 80,
  listenAcceptChanceRandom: false,
  cooldownMinutes: 10,
  taPushEnabled: true,
  taPushChance: 15,
  taPushChanceRandom: false,
  widgetCoverMode: 'song',
  widgetLayout: 'wide',
  taReserveChance: 6,
  taReserveChanceRandom: false,
  taNextChance: 15,
  taNextChanceRandom: false,
  taRandomChance: 10,
  taRandomChanceRandom: false,
  taModeChance: 5,
  taModeChanceRandom: false,
  taMode: 'random',
  taPauseEnabled: true,
  taPauseChance: 3,
  taPauseChanceRandom: false,
  taFavoriteChance: 20,
  taFavoriteChanceRandom: false,
  lyricChance: 60,
  lyricChanceRandom: false,
  lyricMax: 4,
  neteaseApi: '',
  neteaseCookie: '',
  volume: 80,
})

function loadArray(key) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function loadObject(key, fallback = {}) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '{}')
    return parsed && typeof parsed === 'object' ? parsed : fallback
  } catch {
    return fallback
  }
}

function loadProbability(value, fallback, max = 100) {
  if (value === undefined || value === null || value === '') return fallback
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(0, number))
}

function loadSettings() {
  const saved = loadObject(SETTINGS_KEY)
  return {
    floatEnabled: saved.floatEnabled === undefined ? false : Boolean(saved.floatEnabled),
    floatOpacity: Math.min(100, Math.max(20, Number(saved.floatOpacity) || 92)),
    requestChance: loadProbability(saved.requestChance, 5, 30),
    requestChanceRandom: Boolean(saved.requestChanceRandom),
    listenAcceptChance: loadProbability(saved.listenAcceptChance, 80),
    listenAcceptChanceRandom: Boolean(saved.listenAcceptChanceRandom),
    cooldownMinutes: [0, 5, 10].includes(Number(saved.cooldownMinutes)) ? Number(saved.cooldownMinutes) : 10,
    widgetCoverMode: saved.widgetCoverMode === 'playlist' ? 'playlist' : 'song',
    widgetLayout: saved.widgetLayout === 'square' ? 'square' : 'wide',
    taPushEnabled: saved.taPushEnabled === undefined ? true : Boolean(saved.taPushEnabled),
    taPushChance: loadProbability(saved.taPushChance, 15),
    taPushChanceRandom: Boolean(saved.taPushChanceRandom),
    taReserveChance: loadProbability(saved.taReserveChance, 6),
    taReserveChanceRandom: Boolean(saved.taReserveChanceRandom),
    taNextChance: loadProbability(saved.taNextChance, 15),
    taNextChanceRandom: Boolean(saved.taNextChanceRandom),
    taRandomChance: loadProbability(saved.taRandomChance, 10),
    taRandomChanceRandom: Boolean(saved.taRandomChanceRandom),
    taModeChance: loadProbability(saved.taModeChance, 5),
    taModeChanceRandom: Boolean(saved.taModeChanceRandom),
    taMode: ['order', 'shuffle', 'single', 'list', 'random'].includes(saved.taMode) ? saved.taMode : 'random',
    taPauseEnabled: saved.taPauseEnabled === undefined ? true : Boolean(saved.taPauseEnabled),
    taPauseChance: loadProbability(saved.taPauseChance, 3),
    taPauseChanceRandom: Boolean(saved.taPauseChanceRandom),
    taFavoriteChance: loadProbability(saved.taFavoriteChance, 20),
    taFavoriteChanceRandom: Boolean(saved.taFavoriteChanceRandom),
    lyricChance: loadProbability(saved.lyricChance, 60),
    lyricChanceRandom: Boolean(saved.lyricChanceRandom),
    lyricMax: Math.min(4, Math.max(1, Number(saved.lyricMax) || 4)),
    neteaseApi: String(saved.neteaseApi || '').trim(),
    neteaseCookie: String(saved.neteaseCookie || '').trim(),
    volume: Math.min(100, Math.max(0, Number(saved.volume ?? 80))),
  }
}

const savedLibrary = loadArray(LIBRARY_KEY).filter((track) => track && track.id && track.source !== 'builtin')
const currentSaved = loadObject(CURRENT_KEY)

export const musicState = reactive({
  library: [...builtinTracks, ...savedLibrary],
  playlists: loadArray(PLAYLISTS_KEY),
  favorites: loadArray(FAVORITES_KEY),
  taFavorites: loadArray(TA_FAVORITES_KEY),
  taFavoritesBy: loadObject(TA_FAVORITES_BY_KEY),
  taPlaylistsBy: loadObject(TA_PLAYLISTS_KEY),
  invites: loadArray(INVITES_KEY),
  lyricQuotes: loadArray(LYRIC_QUOTES_KEY),
  withContactId: typeof currentSaved.withContactId === 'string' ? currentSaved.withContactId : '',
  history: loadArray(HISTORY_KEY),
  myHistory: loadArray(MY_HISTORY_KEY),
  currentId: typeof currentSaved.id === 'string' ? currentSaved.id : '',
  playing: false,
  currentTime: 0,
  duration: 0,
  mode: ['order', 'shuffle', 'single', 'list'].includes(currentSaved.mode) ? currentSaved.mode : 'list',
  queue: Array.isArray(currentSaved.queue) ? currentSaved.queue : [],
  floatClosed: false,
  floatMin: false,
  lastAction: '',
  loadingTrackId: '',
  changeDirection: 'next',
  changeSerial: 0,
  lyricLoading: '',
  sleepAt: 0,
  sleepEnd: false,
})
export const musicSettings = reactive(loadSettings())

// 内置示例曲目（淡海 / 海豹午睡 / 争渡）已下线：清掉旧存档里指向 builtin-* 的残留引用，
// 否则收藏、队列、听歌记录里会留下点不开的空条目。
const isBuiltinRef = (id) => typeof id === 'string' && id.startsWith('builtin-')
musicState.favorites = musicState.favorites.filter((id) => !isBuiltinRef(id))
musicState.taFavorites = musicState.taFavorites.filter((id) => !isBuiltinRef(id))
musicState.queue = musicState.queue.filter((id) => !isBuiltinRef(id))
musicState.history = musicState.history.filter((item) => !isBuiltinRef(item?.trackId))
musicState.myHistory = musicState.myHistory.filter((item) => !isBuiltinRef(item?.trackId))
musicState.taFavoritesBy = Object.fromEntries(
  Object.entries(musicState.taFavoritesBy || {}).map(([cid, ids]) => [cid, Array.isArray(ids) ? ids.filter((id) => !isBuiltinRef(id)) : []])
)
musicState.taPlaylistsBy = Object.fromEntries(
  Object.entries(musicState.taPlaylistsBy || {}).map(([cid, lists]) => [cid, Array.isArray(lists) ? lists : []])
)
musicState.invites = musicState.invites.filter((item) => item && !isBuiltinRef(item.trackId))
musicState.lyricQuotes = musicState.lyricQuotes.filter((item) => item && !isBuiltinRef(item.trackId))
if (!Object.keys(musicState.taFavoritesBy).length && musicState.taFavorites.length) {
  const cid = chatState.activeId || primaryContact()?.id || ''
  if (cid) musicState.taFavoritesBy[cid] = musicState.taFavorites.filter((id) => !isBuiltinRef(id))
}
if (isBuiltinRef(musicState.currentId)) {
  musicState.currentId = ''
  musicState.currentTime = 0
  musicState.duration = 0
}

let audio = null
let inviteTimer = null
let favoriteTimer = null
let pauseTimer = null
let nextTimer = null
let lyricTimer = null
let taPushTimer = null
const inviteResponseTimers = new Map()
const chatPushTimers = new Map()
const chatPushSeen = new Map()
const objectUrls = new Map()

function chance(percent, random = false) {
  if (random === true) return Math.random() < 0.5
  return Math.random() * 100 < Math.min(100, Math.max(0, Number(percent) || 0))
}
function saveArray(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch {}
}
function saveObject(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value && typeof value === 'object' ? value : {})) } catch {}
}
export function trackById(id) {
  return musicState.library.find((track) => track.id === id) || null
}
export const currentTrack = computed(() => trackById(musicState.currentId))
export function formatMusicTime(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
export function cleanTrackName(filename) {
  return String(filename || '未命名音频').replace(/\.[^.]+$/, '').trim() || '未命名音频'
}

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('当前浏览器不支持本地音乐缓存'))
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
async function putFile(id, file) {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite')
    tx.objectStore(DB_STORE).put(file, id)
    tx.oncomplete = () => resolve(true)
    tx.onerror = () => reject(tx.error)
  })
}
async function getFile(id) {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readonly')
    const request = tx.objectStore(DB_STORE).get(id)
    request.onsuccess = () => resolve(request.result || null)
    request.onerror = () => reject(request.error)
  })
}
async function deleteFile(id) {
  try {
    const db = await openDb()
    db.transaction(DB_STORE, 'readwrite').objectStore(DB_STORE).delete(id)
  } catch {}
}

function persistLibrary() {
  saveArray(LIBRARY_KEY, musicState.library.filter((track) => track.source !== 'builtin'))
}
function persistAll() {
  persistLibrary()
  saveArray(PLAYLISTS_KEY, musicState.playlists)
  saveArray(FAVORITES_KEY, musicState.favorites)
  saveArray(TA_FAVORITES_KEY, musicState.taFavorites)
  saveObject(TA_FAVORITES_BY_KEY, musicState.taFavoritesBy)
  saveObject(TA_PLAYLISTS_KEY, musicState.taPlaylistsBy)
  saveArray(INVITES_KEY, musicState.invites.slice(0, 200))
  saveArray(LYRIC_QUOTES_KEY, musicState.lyricQuotes.slice(0, 300))
  saveArray(HISTORY_KEY, musicState.history.slice(0, 300))
  saveArray(MY_HISTORY_KEY, musicState.myHistory.slice(0, 300))
  saveArray(SETTINGS_KEY, musicSettings)
  try {
    localStorage.setItem(CURRENT_KEY, JSON.stringify({ id: musicState.currentId, mode: musicState.mode, queue: musicState.queue, withContactId: musicState.withContactId }))
  } catch {}
}

function initAudio() {
  if (audio || typeof Audio === 'undefined') return audio
  audio = new Audio()
  audio.preload = 'metadata'
  audio.volume = Math.min(1, Math.max(0, (Number(musicSettings.volume) || 80) / 100))
  audio.addEventListener('loadedmetadata', () => {
    musicState.duration = Number.isFinite(audio.duration) ? audio.duration : 0
    const current = trackById(musicState.currentId)
    if (current && musicState.duration) current.duration = musicState.duration
    persistLibrary()
  })
  audio.addEventListener('timeupdate', () => {
    musicState.currentTime = Number(audio.currentTime) || 0
    if (!musicState.duration && Number.isFinite(audio.duration)) musicState.duration = audio.duration
    if (musicState.sleepAt && Date.now() >= musicState.sleepAt) {
      musicState.sleepAt = 0
      pauseMusic()
      musicState.lastAction = '定时停止到了 · 已暂停'
    }
  })
  audio.addEventListener('play', () => {
    musicState.playing = true
    updateMediaSession(currentTrack.value, true)
    armTaActions()
  })
  audio.addEventListener('pause', () => { musicState.playing = false; updateMediaSession(currentTrack.value, false) })
  audio.addEventListener('ended', () => handleTrackEnded())
  audio.addEventListener('error', () => {
    musicState.playing = false
    musicState.lastAction = '当前音频无法播放，请检查链接或文件。'
  })
  return audio
}

function updateMediaSession(track, playing = false) {
  try {
    if (!('mediaSession' in navigator) || !navigator.mediaSession) return
    navigator.mediaSession.playbackState = track ? (playing ? 'playing' : 'paused') : 'none'
    if (track && 'MediaMetadata' in window) {
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: track.name || '未知歌曲',
        artist: track.artist || '未知歌手',
        album: '争渡音乐',
        artwork: track.cover ? [{ src: track.cover, sizes: '512x512' }] : [],
      })
    }
    if (!window.__zhengduMusicMediaBound) {
      window.__zhengduMusicMediaBound = true
      navigator.mediaSession.setActionHandler('play', () => playMusic())
      navigator.mediaSession.setActionHandler('pause', () => pauseMusic())
      navigator.mediaSession.setActionHandler('previoustrack', () => playPrev())
      navigator.mediaSession.setActionHandler('nexttrack', () => playNext())
    }
  } catch {}
}
function addMyHistory(track) {
  if (!track) return
  musicState.myHistory = [
    { id: `mh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, trackId: track.id, trackName: track.name, artist: track.artist, ts: Date.now() },
    ...musicState.myHistory.filter((item) => item.trackId !== track.id),
  ].slice(0, 300)
  persistAll()
}
function addInviteHistory(track, triggerType = 'invite') {
  if (!track) return
  musicState.history = [
    { id: `mhi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, trackId: track.id, trackName: track.name, artist: track.artist, triggerType, ts: Date.now() },
    ...musicState.history,
  ].slice(0, 300)
  persistAll()
}
function requestCooldownReady() {
  try {
    const last = Number(localStorage.getItem(REQUEST_TIME_KEY)) || 0
    return Date.now() - last >= Math.max(0, Number(musicSettings.cooldownMinutes) || 0) * 60000
  } catch {
    return true
  }
}
function setTaMusicAction(text) {
  musicState.lastAction = text
  showAppNotice({
    actionPage: 'music',
    name: '争渡音乐',
    avatar: '♪',
    color: 'var(--theme-primary)',
    text,
  })
}
function markRequestTime() {
  try { localStorage.setItem(REQUEST_TIME_KEY, String(Date.now())) } catch {}
}
function hasPendingTogetherInvite(cid) {
  return Boolean(cid) && musicState.invites.some((item) => item && item.cid === cid && item.status === 'waiting')
}
function scheduleInvite(track) {
  clearTimeout(inviteTimer)
  inviteTimer = null
  if (!track || !requestCooldownReady() || !chance(musicSettings.requestChance, musicSettings.requestChanceRandom)) return
  const cid = currentMusicContactId()
  if (!cid || musicState.withContactId || hasPendingTogetherInvite(cid)) return
  inviteTimer = setTimeout(() => {
    inviteTimer = null
    if (!requestCooldownReady() || musicState.withContactId || hasPendingTogetherInvite(cid)) return
    markRequestTime()
    createMusicInvite(null, cid)
  }, 5000)
}
function scheduleTaFavorite(track) {
  clearTimeout(favoriteTimer)
  if (!track || !chance(musicSettings.taFavoriteChance, musicSettings.taFavoriteChanceRandom)) return
  favoriteTimer = setTimeout(() => {
    if (!musicState.taFavorites.includes(track.id)) musicState.taFavorites = [track.id, ...musicState.taFavorites]
    setTaMusicAction(`TA 收藏了《${track.name}》`)
    persistAll()
  }, 6500)
}
function scheduleTaPause(track) {
  clearTimeout(pauseTimer)
  if (!track || !musicSettings.taPauseEnabled || !chance(musicSettings.taPauseChance, musicSettings.taPauseChanceRandom)) return
  pauseTimer = setTimeout(() => {
    if (musicState.currentId !== track.id || !musicState.playing) return
    pauseMusic()
    setTaMusicAction(`TA 暂停了《${track.name}》`)
    setTimeout(() => { if (musicState.currentId === track.id) playMusic() }, 2600)
  }, 15000)
}
function scheduleTaNext(track) {
  clearTimeout(nextTimer)
  if (!track || !chance(musicSettings.taNextChance, musicSettings.taNextChanceRandom)) return
  nextTimer = setTimeout(() => {
    if (musicState.currentId !== track.id || !musicState.playing) return
    playNext()
    setTaMusicAction('TA 主动切了下一首')
  }, 8000 + Math.random() * 120000)
}
function pickSongForPush(excludeId = '') {
  const pool = musicState.library.filter((track) => track && track.id && track.id !== excludeId)
  if (pool.length) return pool[Math.floor(Math.random() * pool.length)]
  return musicState.library.find((track) => track && track.id) || null
}

export function pushSongToChat(track, contactId = '', options = {}) {
  const cid = contactId || currentMusicContactId()
  const target = track && track.id ? (trackById(track.id) || track) : null
  if (!cid || !target || !trackById(target.id)) return null
  const songName = target.name || '未命名歌曲'
  const message = receiveIncomingMessage({
    type: 'songPush',
    trackId: target.id,
    trackName: songName,
    artist: target.artist || '',
    cover: target.cover || target.pic || '',
    text: `${contactMusicName(cid)} 推了一首：《${songName}》`,
    sourceLabels: ['推歌'],
    sourceGroup: options.source || '推歌',
  }, cid)
  if (!message) return null
  if (musicState.withContactId === cid && musicState.currentId !== target.id && !musicState.queue.includes(target.id)) {
    musicState.queue = [...musicState.queue, target.id]
  }
  setTaMusicAction(`${contactMusicName(cid)} 给你推了一首《${target.name || '未命名歌曲'}》`, cid)
  persistAll()
  return message
}

function scheduleTaPush(track) {
  clearTimeout(taPushTimer)
  taPushTimer = null
  if (!track || musicSettings.taPushEnabled === false) return
  const cid = currentMusicContactId()
  if (!cid) return
  if (!chance(musicSettings.taPushChance, musicSettings.taPushChanceRandom)) return
  const pool = musicState.library.filter((item) => item && item.id && item.id !== track.id)
  if (!pool.length) return
  taPushTimer = setTimeout(() => {
    taPushTimer = null
    if (musicState.currentId !== track.id || !musicState.playing) return
    const picked = pool[Math.floor(Math.random() * pool.length)]
    if (picked) pushSongToChat(picked, cid)
  }, 10000 + Math.random() * 15000)
}

function scheduleChatSongPush(contactId = '') {
  if (!contactId || musicSettings.taPushEnabled === false) return
  if (!chance(musicSettings.taPushChance, musicSettings.taPushChanceRandom)) return
  const old = chatPushTimers.get(contactId)
  if (old) clearTimeout(old)
  const timer = setTimeout(() => {
    chatPushTimers.delete(contactId)
    if (!contactById(contactId)) return
    const picked = pickSongForPush(musicState.currentId)
    if (picked) pushSongToChat(picked, contactId)
  }, 1800 + Math.random() * 2200)
  chatPushTimers.set(contactId, timer)
}

function armTaActions() {
  const track = currentTrack.value
  clearTimeout(taPushTimer)
  taPushTimer = null
  clearTimeout(favoriteTimer)
  clearTimeout(pauseTimer)
  clearTimeout(nextTimer)
  clearTimeout(lyricTimer)
  if (!track) return
  scheduleInvite(track)
  scheduleTaPush(track)
  scheduleTaFavorite(track)
  scheduleTaPause(track)
  scheduleTaNext(track)
  scheduleLyricQuote(track)
}
function reserveRandomTrack() {
  const pool = musicState.library.filter((track) => track.id !== musicState.currentId)
  if (!pool.length || !chance(musicSettings.taReserveChance, musicSettings.taReserveChanceRandom)) return
  const track = pool[Math.floor(Math.random() * pool.length)]
  musicState.queue = [...musicState.queue, track.id]
  setTaMusicAction(`TA 把《${track.name}》加入了播放队列`)
}
async function resolvePlayableUrl(track) {
  if (!track) return ''
  if (track.url) return track.url
  if (track.source !== 'upload') return ''
  if (objectUrls.has(track.id)) return objectUrls.get(track.id)
  const file = await getFile(track.id)
  if (!file) return ''
  const url = URL.createObjectURL(file)
  objectUrls.set(track.id, url)
  return url
}
export async function playTrack(id, options = {}) {
  const track = trackById(id)
  if (!track) return false
  const player = initAudio()
  if (!player) return false
  musicState.loadingTrackId = id
  const previousId = musicState.currentId
  const previousIndex = musicState.library.findIndex((item) => item.id === previousId)
  const nextIndex = musicState.library.findIndex((item) => item.id === id)
  try {
    const url = await resolvePlayableUrl(track)
    if (!url) {
      musicState.lastAction = '这个音频没有可用的播放地址。'
      return false
    }
    if (musicState.currentId !== id) {
      musicState.changeDirection = options.direction
        || (previousIndex >= 0 && nextIndex >= 0 && nextIndex < previousIndex ? 'prev' : 'next')
      musicState.changeSerial += 1
      musicState.currentId = id
      musicState.currentTime = 0
      musicState.duration = Number(track.duration) || 0
    }
    player.src = url
    player.load()
    if (options.autoplay !== false) {
      await player.play()
      addMyHistory(track)
      reserveRandomTrack()
    }
    persistAll()
    return true
  } catch {
    musicState.playing = false
    musicState.lastAction = '播放失败，请检查音频链接或文件格式。'
    return false
  } finally {
    musicState.loadingTrackId = ''
  }
}

export function playMusic() {
  if (!musicState.currentId) {
    const first = musicState.library[0]
    return first ? playTrack(first.id) : Promise.resolve(false)
  }
  const player = initAudio()
  if (!player) return Promise.resolve(false)
  return player.play().then(() => true).catch(() => false)
}
export function pauseMusic() {
  if (audio) audio.pause()
}
export function togglePlay() {
  return musicState.playing ? (pauseMusic(), Promise.resolve(false)) : playMusic()
}
export function seekMusic(seconds) {
  if (!audio) return
  const value = Math.max(0, Math.min(Number(musicState.duration) || 0, Number(seconds) || 0))
  audio.currentTime = value
  musicState.currentTime = value
}

export function playNext(options = {}) {
  let nextId = musicState.queue[0]
  if (nextId) musicState.queue = musicState.queue.slice(1)
  if (!nextId) {
    const list = musicState.library
    if (!list.length) return false
    const index = Math.max(0, list.findIndex((track) => track.id === musicState.currentId))
    if (musicState.mode === 'order' && options.auto === true && index >= list.length - 1) {
      pauseMusic()
      return false
    }
    const shufflePool = list.length > 1 ? list.filter((item) => item.id !== musicState.currentId) : list
    const next = musicState.mode === 'shuffle'
      ? shufflePool[Math.floor(Math.random() * shufflePool.length)]
      : list[(index + 1) % list.length]
    nextId = next.id
  }
  return playTrack(nextId, { direction: 'next' })
}
export function playPrev() {
  const list = musicState.library
  if (!list.length) return false
  const index = Math.max(0, list.findIndex((track) => track.id === musicState.currentId))
  return playTrack(list[(index - 1 + list.length) % list.length].id, { direction: 'prev' })
}
export function handleTrackEnded() {
  if (musicState.sleepEnd) {
    musicState.sleepEnd = false
    pauseMusic()
    musicState.lastAction = '播完这首就停 · 已暂停'
    return
  }
  const track = currentTrack.value
  if (musicState.mode === 'single') {
    seekMusic(0)
    playMusic()
    return
  }
  if (track && chance(musicSettings.taRandomChance, musicSettings.taRandomChanceRandom)) {
    const pool = musicState.library.filter((item) => item.id !== track.id)
    if (pool.length) {
      setTaMusicAction('TA 随机切了一首歌')
      playTrack(pool[Math.floor(Math.random() * pool.length)].id, { direction: 'next' })
      return
    }
  }
  if (track && chance(musicSettings.taModeChance, musicSettings.taModeChanceRandom)) {
    const modes = MUSIC_MODES.map((item) => item.id)
    const selectedMode = musicSettings.taMode === 'random'
      ? modes[Math.floor(Math.random() * modes.length)]
      : musicSettings.taMode
    if (modes.includes(selectedMode)) musicState.mode = selectedMode
    const modeLabel = MUSIC_MODES.find((item) => item.id === musicState.mode)?.label || '随机播放'
    setTaMusicAction(`TA 将播放模式切换为「${modeLabel}」`)
  }
  playNext({ auto: true })
}
export function setMusicMode(mode) {
  if (!['order', 'shuffle', 'single', 'list'].includes(mode)) return
  musicState.mode = mode
  persistAll()
}

export async function addMusicFiles(files, playlistId = '') {
  const list = Array.from(files || [])
  const added = []
  for (const file of list) {
    if (!file || (!file.type.startsWith('audio/') && !/\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name))) continue
    const id = `upload-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    try {
      await putFile(id, file)
      const track = {
        id,
        name: cleanTrackName(file.name),
        artist: '本地音乐',
        url: '',
        source: 'upload',
        duration: 0,
        playlistId: playlistId || '',
        addedAt: Date.now(),
      }
      musicState.library.push(track)
      added.push(track)
    } catch {}
  }
  persistLibrary()
  return added
}

export function addMusicUrl({ url, name, artist = '未知歌手', playlistId = '', cover = '', source = 'url', sourceId = '', lyric = '' }) {
  const cleanUrl = String(url || '').trim()
  if (!cleanUrl) return null
  const stableId = sourceId ? `netease-${sourceId}` : ''
  if (stableId && musicState.library.some((track) => track.id === stableId)) return null
  const track = {
    id: stableId || `url-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: String(name || '').trim() || '在线音频',
    artist: String(artist || '').trim() || '未知歌手',
    url: cleanUrl,
    cover: String(cover || '').trim(),
    lyric: String(lyric || ''),
    source,
    sourceId: String(sourceId || ''),
    duration: 0,
    playlistId: playlistId || '',
    addedAt: Date.now(),
  }
  musicState.library.push(track)
  persistLibrary()
  return track
}

export async function removeMusicTracks(ids) {
  const targets = new Set(Array.isArray(ids) ? ids : [ids])
  for (const id of targets) {
    const track = trackById(id)
    if (!track || track.source === 'builtin') continue
    if (track.source === 'upload') await deleteFile(id)
    const objectUrl = objectUrls.get(id)
    if (objectUrl) URL.revokeObjectURL(objectUrl)
    objectUrls.delete(id)
  }
  musicState.library = musicState.library.filter((track) => !targets.has(track.id) || track.source === 'builtin')
  musicState.favorites = musicState.favorites.filter((id) => !targets.has(id))
  musicState.taFavorites = musicState.taFavorites.filter((id) => !targets.has(id))
  musicState.queue = musicState.queue.filter((id) => !targets.has(id))
  if (targets.has(musicState.currentId)) {
    musicState.currentId = ''
    musicState.currentTime = 0
    musicState.duration = 0
    pauseMusic()
  }
  persistAll()
}

/**
 * 待清理的网易云歌曲：只认带 sourceId 的在线歌曲（本地文件、内置曲目、普通直链都不参与）
 */
export function neteaseCleanCandidates() {
  return musicState.library.filter(
    (track) => track && track.sourceId && ['url', 'netease'].includes(track.source)
  )
}

const PROBE_CONCURRENCY = 8
const PROBE_TIMEOUT = 8000
const PROBE_TOTAL_TIMEOUT = 30000
// 网易云的会员歌常给出 30 秒试听片段：能播、也有 302，但时长卡在 30 秒。
// 留 1 秒容差（元数据里有时是 30.02 / 30.5）。
const PREVIEW_MAX_SECONDS = 31

/** 用 audio 元素只拉元数据读时长；读不到返回 null（绝不当成 0 秒） */
function probeDuration(url, timeout = PROBE_TIMEOUT) {
  return new Promise((resolve) => {
    if (typeof Audio === 'undefined') {
      resolve(null)
      return
    }
    let settled = false
    const audio = new Audio()
    let timer = null
    const finish = (value) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      try {
        audio.removeAttribute('src')
        audio.load()
      } catch {}
      resolve(value)
    }
    timer = setTimeout(() => finish(null), timeout)
    audio.preload = 'metadata'
    audio.addEventListener('loadedmetadata', () => {
      const value = Number(audio.duration)
      finish(Number.isFinite(value) && value > 0 ? value : null)
    }, { once: true })
    audio.addEventListener('error', () => finish(null), { once: true })
    try {
      audio.src = url
    } catch {
      finish(null)
    }
  })
}

/**
 * 单首探测：能不能播，以及是不是 30 秒试听。
 * 可播判据与播放链路一致：免费歌 meting ?type=url 会 302 到网易 CDN（response.redirected），
 * 或响应本身就是 audio/*；会员/付费/失效歌返回 200 + text/html 空正文且无跳转。
 * 探测失败（网络/超时）返回 unknown，绝不当作可删。
 * @returns {Promise<{ verdict: 'playable'|'blocked'|'unknown', duration: number|null }>}
 */
function probePlayable(songId) {
  return new Promise((resolve) => {
    let settled = false
    let controller = null
    let timer = null
    const finish = (result) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      resolve(result)
    }
    try {
      controller = typeof AbortController !== 'undefined' ? new AbortController() : null
    } catch {
      controller = null
    }
    timer = setTimeout(() => {
      try { controller?.abort() } catch {}
      finish({ verdict: 'unknown', duration: null })
    }, PROBE_TIMEOUT)

    fetch(toPlayUrl(songId), controller ? { signal: controller.signal } : undefined)
      .then(async (response) => {
        let type = ''
        try { type = response.headers?.get('content-type') || '' } catch {}
        const playable = Boolean(response.redirected) || /^audio\//i.test(type)
        if (!playable) {
          finish({ verdict: 'blocked', duration: null })
          try { controller?.abort() } catch {}
          try { response.body?.cancel?.() } catch {}
          return
        }
        // 拿到 302 之后的真实 CDN 地址，用它读时长
        const finalUrl = response.url || toPlayUrl(songId)
        try { controller?.abort() } catch {}
        try { response.body?.cancel?.() } catch {}
        const duration = await probeDuration(finalUrl)
        finish({ verdict: 'playable', duration })
      })
      .catch(() => finish({ verdict: 'unknown', duration: null }))
  })
}

/**
 * 批量检测网易云会员/付费歌曲。
 * preview：能播但时长只有 30 秒上下，会被一键清理。
 * blocked：完全不可播，仅作为检测结果返回，不自动删除。
 * @param {(progress: { done: number, total: number }) => void} [onProgress]
 * @returns {Promise<{ ok: boolean, total: number, probed: number, candidates: number,
 *   unplayable: object[], preview: object[], removable: object[], unknown: number }>}
 *   ok=false 表示一首都没探到（服务不可用），调用方不应据此删歌。
 */
export async function scanUnplayableNetease(onProgress) {
  const candidates = neteaseCleanCandidates()
  const uniqueIds = []
  candidates.forEach((track) => {
    const id = String(track.sourceId)
    if (!uniqueIds.includes(id)) uniqueIds.push(id)
  })
  if (!uniqueIds.length) {
    return { ok: true, total: 0, probed: 0, candidates: 0, unplayable: [], preview: [], removable: [], unknown: 0 }
  }

  const verdict = new Map()
  let cursor = 0
  let done = 0
  const startedAt = Date.now()
  const expired = () => Date.now() - startedAt > PROBE_TOTAL_TIMEOUT

  async function worker() {
    while (cursor < uniqueIds.length && !expired()) {
      const id = uniqueIds[cursor]
      cursor += 1
      const result = await probePlayable(id)
      verdict.set(id, result)
      done += 1
      if (typeof onProgress === 'function') onProgress({ done, total: uniqueIds.length })
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(PROBE_CONCURRENCY, uniqueIds.length) }, () => worker())
  )

  const values = [...verdict.values()]
  const probed = values.filter((value) => value.verdict !== 'unknown').length
  const unknown = values.filter((value) => value.verdict === 'unknown').length
  const blockedIds = new Set(
    [...verdict.entries()].filter(([, value]) => value.verdict === 'blocked').map(([id]) => id)
  )
  const previewIds = new Set(
    [...verdict.entries()]
      .filter(([, value]) => value.verdict === 'playable'
        && typeof value.duration === 'number'
        && value.duration > 0
        && value.duration <= PREVIEW_MAX_SECONDS)
      .map(([id]) => id)
  )

  const unplayable = candidates.filter((track) => blockedIds.has(String(track.sourceId)))
  const preview = candidates.filter((track) => previewIds.has(String(track.sourceId)))
  // 清理功能只删除“能播放但只有试听片段”的会员歌曲，完全不可播的歌曲不自动删除。
  const removable = preview

  return {
    ok: probed > 0,
    total: uniqueIds.length,
    probed,
    candidates: candidates.length,
    unplayable,
    preview,
    removable,
    unknown,
  }
}

export function setTrackPlaylist(trackId, playlistId) {
  const track = trackById(trackId)
  if (!track || track.source === 'builtin') return false
  track.playlistId = String(playlistId || '')
  persistLibrary()
  return true
}
export function addPlaylist(name) {
  const clean = String(name || '').trim()
  if (!clean) return null
  const playlist = { id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: clean, createdAt: Date.now() }
  musicState.playlists.push(playlist)
  persistAll()
  return playlist
}
export function removePlaylist(id) {
  musicState.playlists = musicState.playlists.filter((playlist) => playlist.id !== id)
  musicState.library.forEach((track) => { if (track.playlistId === id) track.playlistId = '' })
  persistAll()
}
export function toggleFavorite(trackId) {
  if (!trackId) return false
  musicState.favorites = musicState.favorites.includes(trackId)
    ? musicState.favorites.filter((id) => id !== trackId)
    : [trackId, ...musicState.favorites]
  persistAll()
  return musicState.favorites.includes(trackId)
}
export function currentMusicContactId() {
  if (musicState.withContactId && contactById(musicState.withContactId)) return musicState.withContactId
  if (chatState.activeId && contactById(chatState.activeId)) return chatState.activeId
  return primaryContact()?.id || ''
}
export function contactMusicName(contactId = '') {
  const contact = contactById(contactId || currentMusicContactId())
  return contact ? contactDisplayName(contact) : '联系人'
}
export function taFavoritesFor(contactId = '') {
  const cid = contactId || currentMusicContactId()
  const raw = cid ? musicState.taFavoritesBy?.[cid] : null
  return Array.isArray(raw) ? raw.filter((id) => trackById(id)) : []
}
export function taPlaylistsFor(contactId = '') {
  const cid = contactId || currentMusicContactId()
  const raw = cid ? musicState.taPlaylistsBy?.[cid] : null
  if (!Array.isArray(raw)) return []
  return raw.map((playlist) => ({
    ...playlist,
    trackIds: Array.isArray(playlist?.trackIds) ? playlist.trackIds.filter((id) => trackById(id)) : [],
  }))
}
export function toggleTaFavorite(trackId, contactId = '', forceAdd = false) {
  if (!trackId || !trackById(trackId)) return false
  const cid = contactId || currentMusicContactId()
  if (!cid) return false
  if (!musicState.taFavoritesBy || typeof musicState.taFavoritesBy !== 'object' || Array.isArray(musicState.taFavoritesBy)) {
    musicState.taFavoritesBy = {}
  }
  const list = Array.isArray(musicState.taFavoritesBy[cid]) ? musicState.taFavoritesBy[cid] : []
  const exists = list.includes(trackId)
  musicState.taFavoritesBy[cid] = forceAdd || !exists
    ? [trackId, ...list.filter((id) => id !== trackId)]
    : list.filter((id) => id !== trackId)
  persistAll()
  return musicState.taFavoritesBy[cid].includes(trackId)
}
export function addTaPlaylist(contactId = '', name = '') {
  const cid = contactId || currentMusicContactId()
  const clean = String(name || '').trim()
  if (!cid || !clean) return null
  if (!musicState.taPlaylistsBy || typeof musicState.taPlaylistsBy !== 'object' || Array.isArray(musicState.taPlaylistsBy)) {
    musicState.taPlaylistsBy = {}
  }
  const playlist = { id: `tapl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: clean, trackIds: [], createdAt: Date.now() }
  musicState.taPlaylistsBy[cid] = [playlist, ...taPlaylistsFor(cid)]
  persistAll()
  return playlist
}
export function removeTaPlaylist(contactId = '', playlistId = '') {
  const cid = contactId || currentMusicContactId()
  if (!cid || !playlistId) return false
  musicState.taPlaylistsBy[cid] = taPlaylistsFor(cid).filter((playlist) => playlist.id !== playlistId)
  persistAll()
  return true
}
export function addTrackToTaPlaylist(contactId = '', playlistId = '', trackId = '') {
  const cid = contactId || currentMusicContactId()
  if (!cid || !playlistId || !trackById(trackId)) return false
  const lists = taPlaylistsFor(cid)
  const list = lists.find((playlist) => playlist.id === playlistId)
  if (!list) return false
  if (!list.trackIds.includes(trackId)) list.trackIds.unshift(trackId)
  musicState.taPlaylistsBy[cid] = lists
  persistAll()
  return true
}
export function removeTrackFromTaPlaylist(contactId = '', playlistId = '', trackId = '') {
  const cid = contactId || currentMusicContactId()
  const lists = taPlaylistsFor(cid)
  const list = lists.find((playlist) => playlist.id === playlistId)
  if (!list) return false
  list.trackIds = list.trackIds.filter((id) => id !== trackId)
  musicState.taPlaylistsBy[cid] = lists
  persistAll()
  return true
}
function contactSongPool(contactId = '', excludeId = '') {
  const cid = contactId || currentMusicContactId()
  const ownIds = [
    ...taFavoritesFor(cid),
    ...taPlaylistsFor(cid).flatMap((playlist) => playlist.trackIds),
  ].filter((id) => id !== excludeId)
  const preferred = [...new Set(ownIds)].map(trackById).filter(Boolean)
  const fallback = musicState.library.filter((track) => track.id !== excludeId)
  if (preferred.length && (Math.random() < 0.72 || !fallback.length)) return preferred
  return fallback
}
export function contactChooseSong(contactId = '', reason = '自主选歌') {
  const cid = contactId || currentMusicContactId()
  const pool = contactSongPool(cid, musicState.currentId)
  if (!pool.length) {
    setTaMusicAction(`${contactMusicName(cid)} 想选歌，但曲库还是空的`, cid)
    return false
  }
  const track = pool[Math.floor(Math.random() * pool.length)]
  musicState.withContactId = cid
  addInviteHistory(track, reason, cid)
  setTaMusicAction(`${contactMusicName(cid)} 自己选了《${track.name}》`, cid)
  playTrack(track.id, { direction: 'next' })
  persistAll()
  return true
}
export function contactChooseMode(contactId = '') {
  const cid = contactId || currentMusicContactId()
  const modes = MUSIC_MODES.map((item) => item.id)
  const selectedMode = musicSettings.taMode === 'random'
    ? modes[Math.floor(Math.random() * modes.length)]
    : musicSettings.taMode
  if (!modes.includes(selectedMode)) return ''
  musicState.mode = selectedMode
  const label = MUSIC_MODES.find((item) => item.id === selectedMode)?.label || selectedMode
  setTaMusicAction(`${contactMusicName(cid)} 把播放模式换成了「${label}」`, cid)
  persistAll()
  return selectedMode
}
function pickRandomListenTrack(excludeId = '') {
  let pool = musicState.library.filter((track) => track && track.id && track.id !== excludeId)
  if (!pool.length) pool = musicState.library.filter((track) => track && track.id)
  if (!pool.length) return null
  return pool[Math.floor(Math.random() * pool.length)]
}

function acceptListenInvite(inviteId, options = {}) {
  const invite = musicState.invites.find((item) => item.id === inviteId)
  if (!invite || invite.status !== 'waiting') return false
  if (invite.direction === 'outgoing' && !options.byContact) return false
  const fixedTrack = invite.trackId ? trackById(invite.trackId) : null
  const track = fixedTrack || pickRandomListenTrack(musicState.currentId)
  if (!track) {
    invite.status = 'empty'
    invite.answeredAt = Date.now()
    setTaMusicAction('曲库还是空的，没法一起听')
    persistAll()
    return false
  }
  invite.status = 'accepted'
  invite.answeredAt = Date.now()
  invite.trackId = track.id
  invite.trackName = track.name
  invite.artist = track.artist || ''
  invite.cover = track.cover || track.pic || ''
  musicState.withContactId = invite.cid
  addInviteHistory(track, invite.direction === 'outgoing' ? '接受邀请 · 一起听' : '一起听', invite.cid)
  setTaMusicAction(`和 ${contactMusicName(invite.cid)} 一起听《${track.name}》`, invite.cid)
  persistAll()
  const result = playTrack(track.id, { direction: 'next' })
  if (invite.navigateOnAccept) {
    Promise.resolve(result).then(() => go('music')).catch(() => {})
  }
  return true
}

function scheduleOutgoingInviteResponse(inviteId) {
  clearTimeout(inviteResponseTimers.get(inviteId))
  const invite = musicState.invites.find((item) => item.id === inviteId)
  if (!invite) return
  const timer = setTimeout(() => {
    inviteResponseTimers.delete(inviteId)
    const live = musicState.invites.find((item) => item.id === inviteId)
    if (!live || live.status !== 'waiting' || live.direction !== 'outgoing') return
    if (!chance(musicSettings.listenAcceptChance, musicSettings.listenAcceptChanceRandom)) {
      live.status = 'declined'
      live.answeredAt = Date.now()
      setTaMusicAction(`${contactMusicName(live.cid)} 婉拒了一起听邀请`, live.cid)
      persistAll()
      return
    }
    acceptListenInvite(live.id, { byContact: true })
  }, 2600 + Math.random() * 3200)
  inviteResponseTimers.set(inviteId, timer)
}

export function createOutgoingListenInvite(contactId = '') {
  const cid = contactId || currentMusicContactId()
  if (!cid) return null
  const existing = musicState.invites.find((item) => item.direction === 'outgoing' && item.cid === cid && item.status === 'waiting')
  if (existing) return existing
  const invite = {
    id: `mi-out-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    cid,
    direction: 'outgoing',
    manual: true,
    trackId: '',
    trackName: '',
    artist: '',
    cover: '',
    status: 'waiting',
    ts: Date.now(),
    navigateOnAccept: true,
  }
  musicState.invites = [invite, ...musicState.invites].slice(0, 200)
  persistAll()
  sendOutgoing({
    type: 'listenInvite',
    inviteId: invite.id,
    trackId: '',
    trackName: '',
    artist: '',
    status: 'waiting',
    text: '邀请你一起听歌',
  }, { targetKind: 'contact', targetId: cid, scheduleReply: false })
  scheduleOutgoingInviteResponse(invite.id)
  return invite
}

export function cancelListenInvite(inviteId) {
  const invite = musicState.invites.find((item) => item.id === inviteId)
  if (!invite || invite.status !== 'waiting') return false
  invite.status = 'cancelled'
  invite.answeredAt = Date.now()
  clearTimeout(inviteResponseTimers.get(inviteId))
  inviteResponseTimers.delete(inviteId)
  persistAll()
  return true
}

export function createMusicInvite(track, contactId = '') {
  const cid = contactId || currentMusicContactId()
  if (!cid || musicState.withContactId === cid || hasPendingTogetherInvite(cid)) return null
  const invite = {
    id: `mi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    trackId: track?.id || '',
    trackName: track?.name || '',
    artist: track?.artist || '',
    cover: track?.cover || track?.pic || '',
    cid,
    direction: 'incoming',
    manual: false,
    status: 'waiting',
    ts: Date.now(),
    navigateOnAccept: false,
  }
  musicState.invites = [invite, ...musicState.invites].slice(0, 200)
  receiveIncomingMessage({
    type: 'listenInvite',
    inviteId: invite.id,
    trackId: invite.trackId,
    trackName: invite.trackName,
    artist: invite.artist,
    cover: invite.cover,
    status: 'waiting',
    text: '想和你一起听歌',
    sourceLabels: ['一起听'],
  }, cid)
  setTaMusicAction(`${contactMusicName(cid)} 邀请你一起听歌`, cid)
  persistAll()
  return invite
}

export function answerMusicInvite(inviteId, answer = 'accepted') {
  const invite = musicState.invites.find((item) => item.id === inviteId)
  if (!invite || invite.status !== 'waiting') return false
  if (invite.direction === 'outgoing') return false
  if (answer === 'accepted') return acceptListenInvite(inviteId)
  invite.status = answer === 'later' ? 'later' : 'declined'
  invite.answeredAt = Date.now()
  if (invite.status === 'later') setTaMusicAction(`先放一放 · ${contactMusicName(invite.cid)} 晚点再问`, invite.cid)
  else setTaMusicAction(`这次没有答应 ${contactMusicName(invite.cid)} 的听歌邀请`, invite.cid)
  persistAll()
  return true
}
export function endTogetherListening() {
  musicState.withContactId = ''
  setTaMusicAction('已结束一起听')
  persistAll()
}
export function clearLyricQuotes() {
  musicState.lyricQuotes = []
  persistAll()
}
export function enqueueTrack(trackId) {
  if (!trackById(trackId)) return false
  musicState.queue = [...musicState.queue, trackId]
  persistAll()
  return true
}
export function clearMusicQueue() {
  musicState.queue = []
  persistAll()
}
export function closeFloat() { musicState.floatClosed = true }
export function reopenFloat() { musicState.floatClosed = false }
export function toggleFloatMin() { musicState.floatMin = !musicState.floatMin }
export function clearMusicHistory() {
  musicState.history = []
  musicState.myHistory = []
  persistAll()
}
export function resetMusicSettings() {
  Object.assign(musicSettings, MUSIC_SETTINGS_DEFAULTS)
  persistAll()
}

watch(musicSettings, persistAll, { deep: true })
watch(
  () => [musicState.library.length, musicState.playlists.length, musicState.favorites.length, musicState.taFavorites.length],
  persistAll
)
initAudio()
export async function ensureTrackLyric(trackId) {
  const track = trackById(trackId)
  if (!track) return ''
  if (track.lyric) return track.lyric
  if (!track.sourceId) return ''
  musicState.lyricLoading = track.id
  try {
    const lyric = await fetchSongLyric(track.sourceId)
    if (lyric) {
      track.lyric = lyric
      persistLibrary()
    }
    return lyric
  } finally {
    if (musicState.lyricLoading === track.id) musicState.lyricLoading = ''
  }
}

export function setMusicVolume(value) {
  const volume = Math.min(100, Math.max(0, Number(value) || 0))
  musicSettings.volume = volume
  if (audio) audio.volume = volume / 100
  persistAll()
}

export function removeQueueTrack(trackId) {
  musicState.queue = musicState.queue.filter((id) => id !== trackId)
  persistAll()
}

export function clearQueueTrack(trackId) {
  removeQueueTrack(trackId)
}

export function setSleepMinutes(minutes) {
  const value = Number(minutes) || 0
  musicState.sleepEnd = false
  musicState.sleepAt = value > 0 ? Date.now() + value * 60000 : 0
}

export function setSleepEnd(enabled) {
  musicState.sleepAt = 0
  musicState.sleepEnd = Boolean(enabled)
}
function lyricLinesFromText(text) {
  const lines = []
  for (const raw of String(text || '').split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g)]
    if (!stamps.length) continue
    const body = raw.replace(/\[[^\]]+\]/g, '').trim()
    if (body) lines.push(body)
  }
  return lines
}

function scheduleLyricQuote(track) {
  clearTimeout(lyricTimer)
  if (!track || !chance(musicSettings.lyricChance, musicSettings.lyricChanceRandom)) return
  let last = 0
  try { last = Number(localStorage.getItem(LAST_LYRIC_KEY)) || 0 } catch {}
  if (Date.now() - last < 12 * 60000) return
  lyricTimer = setTimeout(async () => {
    if (musicState.currentId !== track.id || !musicState.playing) return
    const cid = currentMusicContactId()
    if (!cid) return
    let lyric = track.lyric || ''
    if (!lyric) lyric = await ensureTrackLyric(track.id)
    const lines = lyricLinesFromText(lyric)
    if (!lines.length) return
    const max = Math.min(4, Math.max(1, Number(musicSettings.lyricMax) || 4))
    const count = 1 + Math.floor(Math.random() * max)
    const start = Math.floor(Math.random() * Math.max(1, lines.length - count + 1))
    const picked = lines.slice(start, start + count)
    if (!picked.length) return
    const text = picked.join('\n')
    musicState.lyricQuotes = [
      {
        id: `lq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        trackId: track.id,
        trackName: track.name,
        cid,
        text,
        ts: Date.now(),
      },
      ...musicState.lyricQuotes,
    ].slice(0, 300)
    sendIncomingText(text, cid)
    setTaMusicAction(`${contactMusicName(cid)} 从《${track.name}》里摘了 ${picked.length} 句`, cid)
    try { localStorage.setItem(LAST_LYRIC_KEY, String(Date.now())) } catch {}
    persistAll()
  }, 10000 + Math.random() * 20000)
}

// 刷新页面后恢复仍在等待答复的“一起听”邀请；联系人回复普通消息时，也有概率直接往聊天里推一首歌。
musicState.invites
  .filter((invite) => invite && invite.status === 'waiting' && invite.direction === 'outgoing')
  .forEach((invite) => scheduleOutgoingInviteResponse(invite.id))

watch(
  () => chatState.contacts.map((contact) => {
    const messages = Array.isArray(contact.messages) ? contact.messages : []
    return `${contact.id}:${messages.length}:${messages[messages.length - 1]?.id || ''}`
  }).join('|'),
  (signature, previousSignature) => {
    if (previousSignature === undefined) {
      for (const contact of chatState.contacts) {
        const messages = Array.isArray(contact.messages) ? contact.messages : []
        chatPushSeen.set(contact.id, messages[messages.length - 1]?.id || '')
      }
      return
    }
    for (const contact of chatState.contacts) {
      const messages = Array.isArray(contact.messages) ? contact.messages : []
      const last = messages[messages.length - 1]
      if (!last) continue
      const previous = chatPushSeen.get(contact.id)
      chatPushSeen.set(contact.id, last.id)
      if (previous === last.id || last.from !== 'other') continue
      if (last.type === 'songPush' || last.type === 'listenInvite') continue
      scheduleChatSongPush(contact.id)
    }
  },
  { immediate: true }
)
