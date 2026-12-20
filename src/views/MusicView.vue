<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ProbabilityField from '../components/ProbabilityField.vue'
import { chatState, contactDisplayName } from '../chat'
import {
  fetchNeteaseDaily,
  fetchPlaylist,
  fetchSongInfo,
  resolveInput,
  resolveShortLink,
  searchNetease,
  toPlayUrl,
} from '../netease-music'
import {
  MUSIC_MODES,
  addMusicFiles,
  addMusicUrl,
  addPlaylist,
  addTaPlaylist,
  addTrackToTaPlaylist,
  answerMusicInvite,
  clearLyricQuotes,
  clearMusicHistory,
  clearMusicQueue,
  currentMusicContactId,
  contactMusicName,
  currentTrack,
  endTogetherListening,
  enqueueTrack,
  ensureTrackLyric,
  formatMusicTime,
  musicSettings,
  musicState,
  playNext,
  playPrev,
  playTrack,
  removeMusicTracks,
  removePlaylist,
  removeQueueTrack,
  removeTaPlaylist,
  removeTrackFromTaPlaylist,
  resetMusicSettings,
  scanUnplayableNetease,
  seekMusic,
  setMusicMode,
  setMusicVolume,
  setSleepEnd,
  setSleepMinutes,
  setTrackPlaylist,
  taFavoritesFor,
  taPlaylistsFor,
  toggleFavorite,
  togglePlay,
  trackById,
} from '../music-player'

const activeTab = ref('find')
const activePlaylistId = ref('')
const favoriteWho = ref('mine')
const playlistOwnerId = ref('mine')
const taPlaylistId = ref('')
const quoteOpen = ref(false)
const search = ref('')
const librarySearch = ref('')
const librarySort = ref('added')
const searchRows = ref([])
const searchBusy = ref(false)
const searchNotice = ref('')
const dailyRows = ref([])
const dailyBusy = ref(false)
const dailyReason = ref('')
const dailySource = ref('local')
const pushSource = ref('web')
const pushBusy = ref(false)
const addUrlOpen = ref(false)
const addUrlText = ref('')
const importing = ref(false)
const playlistOpen = ref(false)
const playlistDraft = ref('')
const settingsOpen = ref(false)
const settingsTab = ref('companion')
const queueOpen = ref(false)
const playerOpen = ref(false)
const playerLyrics = ref(false)
const sleepOpen = ref(false)
const cleanOpen = ref(false)
const cleanBusy = ref(false)
const cleanProgress = ref({ done: 0, total: 0 })
const cleanResult = ref(null)
const batchMode = ref(false)
const selectedIds = ref([])
const fileInput = ref(null)
const lyricsWrapRef = ref(null)
const lyricLineRefs = ref([])
const notice = ref('')
let searchToken = 0

const taPlaylistCount = computed(() => Object.values(musicState.taPlaylistsBy || {}).reduce((sum, lists) => sum + (Array.isArray(lists) ? lists.length : 0), 0))
const taFavoriteCount = computed(() => Object.values(musicState.taFavoritesBy || {}).reduce((sum, ids) => sum + (Array.isArray(ids) ? ids.length : 0), 0))
const tabs = [
  { id: 'find', label: '发现', count: () => '' },
  { id: 'library', label: '曲库', count: () => musicState.library.length },
  { id: 'playlists', label: '歌单', count: () => musicState.playlists.length + taPlaylistCount.value },
  { id: 'favorites', label: '收藏', count: () => musicState.favorites.length + taFavoriteCount.value },
  { id: 'rec', label: '一起听', count: () => musicState.invites.filter((invite) => invite.status === 'waiting').length + musicState.history.length },
]

const pushStyles = [
  '华语 经典', '粤语 流行', '民谣 吉他', '古风 国风', '说唱', '摇滚',
  '电子 舞曲', '节奏布鲁斯', '爵士', '钢琴曲 纯音乐', '新世纪 轻音乐',
  '动漫 日语', '韩语 流行', '欧美 流行', '拉丁', '乡村音乐', '老歌 八十年代',
  '情歌', '深夜 安静', '治愈', '轻快', '影视原声', '游戏音乐', '女声', '男声', '合唱',
]

const currentMode = computed(() => MUSIC_MODES.find((mode) => mode.id === musicState.mode) || MUSIC_MODES[3])
const currentFavorite = computed(() => Boolean(currentTrack.value && musicState.favorites.includes(currentTrack.value.id)))
const progressPercent = computed(() => musicState.duration > 0 ? Math.min(100, musicState.currentTime / musicState.duration * 100) : 0)
const activeContactName = computed(() => {
  const cid = currentMusicContactId()
  const contact = chatState.contacts.find((item) => item.id === cid)
  return contact ? contactDisplayName(contact) : '联系人'
})
const favoriteContacts = computed(() => chatState.contacts.filter((contact) => contact.kind !== 'group'))
const favoriteOwnerName = computed(() => favoriteWho.value === 'mine' ? '我的' : contactMusicName(favoriteWho.value))
const playlistOwnerName = computed(() => playlistOwnerId.value === 'mine' ? '我的' : contactMusicName(playlistOwnerId.value))
const pendingInvites = computed(() => musicState.invites.filter((invite) => invite && invite.status === 'waiting' && invite.direction !== 'outgoing'))
const currentTogetherName = computed(() => musicState.withContactId ? contactMusicName(musicState.withContactId) : '')
const sortedLibrary = computed(() => {
  const keyword = librarySearch.value.trim().toLowerCase()
  let rows = musicState.library.filter((track) => !keyword || `${track.name} ${track.artist}`.toLowerCase().includes(keyword))
  if (librarySort.value === 'name') rows = rows.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh-Hans-CN'))
  if (librarySort.value === 'artist') rows = rows.slice().sort((a, b) => String(a.artist).localeCompare(String(b.artist), 'zh-Hans-CN'))
  return rows
})
const favoriteTracks = computed(() => musicState.favorites.map(trackById).filter(Boolean))
const taFavoriteTracks = computed(() => favoriteWho.value === 'mine' ? [] : taFavoritesFor(favoriteWho.value).map(trackById).filter(Boolean))
const queueTracks = computed(() => musicState.queue.map(trackById).filter(Boolean))
const activePlaylist = computed(() => musicState.playlists.find((playlist) => playlist.id === activePlaylistId.value) || musicState.playlists[0] || null)
const activePlaylistTracks = computed(() => activePlaylist.value ? musicState.library.filter((track) => track.playlistId === activePlaylist.value.id) : [])
const taPlaylists = computed(() => playlistOwnerId.value === 'mine' ? [] : taPlaylistsFor(playlistOwnerId.value))
const activeTaPlaylist = computed(() => taPlaylists.value.find((playlist) => playlist.id === taPlaylistId.value) || taPlaylists.value[0] || null)
const activeTaPlaylistTracks = computed(() => activeTaPlaylist.value ? activeTaPlaylist.value.trackIds.map(trackById).filter(Boolean) : [])
const currentPlaylistName = computed(() => playlistOwnerId.value === 'mine' ? activePlaylist.value?.name || '' : activeTaPlaylist.value?.name || '')
const lyricLines = computed(() => parseLyric(currentTrack.value?.lyric || ''))
const lyricIndex = computed(() => {
  if (!lyricLines.value.length) return -1
  const time = musicState.currentTime + 0.15
  let index = -1
  for (let i = 0; i < lyricLines.value.length; i += 1) {
    if (lyricLines.value[i].time <= time) index = i
    else break
  }
  return index
})
const nextTracks = computed(() => {
  if (queueTracks.value.length) return queueTracks.value.slice(0, 3)
  const list = musicState.library
  if (!currentTrack.value || !list.length) return list.slice(0, 3)
  const index = list.findIndex((track) => track.id === currentTrack.value.id)
  return [0, 1, 2].map((offset) => list[(index + 1 + offset) % list.length]).filter(Boolean).slice(0, 3)
})
const recentInvites = computed(() => musicState.history.slice(0, 40))
const listeningStats = computed(() => {
  const rows = musicState.myHistory || []
  const unique = new Set(rows.map((item) => item.trackId))
  return { plays: rows.length, unique: unique.size, favorites: musicState.favorites.length }
})
const todayLabel = computed(() => {
  const date = new Date()
  return `${date.getFullYear()}.${date.getMonth() + 1}.${date.getDate()}`
})
const playerSub = computed(() => {
  if (!currentTrack.value) return `${musicState.library.length} 首曲库 · 点「添加」收歌`
  return `${musicState.playing ? '正在播放' : '已暂停'} · ${currentTrack.value.artist || '未知歌手'}`
})

function notify(text) {
  notice.value = text
  window.clearTimeout(notify.timer)
  notify.timer = window.setTimeout(() => { if (notice.value === text) notice.value = '' }, 2400)
}
function setTab(tab) {
  activeTab.value = tab
  batchMode.value = false
  selectedIds.value = []
}
function openSourceSettings() {
  settingsTab.value = 'account'
  settingsOpen.value = true
}
function chooseFiles() {
  fileInput.value?.click()
}
async function onFiles(event) {
  const files = event.target.files
  event.target.value = ''
  const added = await addMusicFiles(files)
  notify(added.length ? `已导入 ${added.length} 首音乐` : '没有找到可导入的音频文件')
}
function playLibraryTrack(track) {
  if (!track) return
  playTrack(track.id)
  if (!playerOpen.value) notify(`正在播放《${track.name}》`)
}
async function collectTrack(row, shouldPlay = false) {
  if (!row?.id) return null
  const existing = musicState.library.find((track) => String(track.sourceId) === String(row.id))
  let track = existing
  if (!track) {
    track = addMusicUrl({
      url: row.playUrl || toPlayUrl(row.id), name: row.name, artist: row.artist,
      cover: row.cover, source: 'netease', sourceId: row.id, lyric: row.lyric || '',
    })
  }
  if (!track) return existing
  if (shouldPlay) playLibraryTrack(track)
  else notify(`已收进曲库：《${track.name}》`)
  return track
}
async function runSearch() {
  const keyword = search.value.trim()
  if (!keyword) { searchNotice.value = '先输入歌名或歌手'; return }
  const token = ++searchToken
  searchBusy.value = true
  searchNotice.value = ''
  searchRows.value = []
  try {
    const rows = await searchNetease(keyword)
    if (token !== searchToken) return
    searchRows.value = rows
    searchNotice.value = rows.length ? '' : '没有搜到结果，换一个关键词试试'
  } catch {
    if (token === searchToken) searchNotice.value = '搜索接口没有答上，过一会儿再试'
  } finally {
    if (token === searchToken) searchBusy.value = false
  }
}
async function randomPush() {
  if (pushBusy.value) return
  pushBusy.value = true
  try {
    let pool = []
    if (pushSource.value === 'library') pool = musicState.library
    if (pushSource.value === 'favorites') pool = favoriteTracks.value
    if (pushSource.value !== 'web') {
      if (!pool.length) { notify(pushSource.value === 'library' ? '曲库还是空的，先收几首歌' : '还没有收藏歌曲'); return }
      const picked = pool[Math.floor(Math.random() * pool.length)]
      playLibraryTrack(picked)
      notify(`随机推送：《${picked.name}》`)
      return
    }
    const style = pushStyles[Math.floor(Math.random() * pushStyles.length)]
    notify(`正在按「${style}」找一首…`)
    const rows = await searchNetease(style)
    if (!rows.length) { notify('这一发没有搜到歌，再推一次试试'); return }
    const row = rows[Math.floor(Math.random() * rows.length)]
    const track = await collectTrack(row, true)
    if (track) notify(`随机推到了《${track.name}》`)
  } catch {
    notify('随机推送没有走通，请检查网络')
  } finally {
    pushBusy.value = false
  }
}
function deterministicShuffle(rows, seedText) {
  let seed = 2166136261
  for (const char of seedText) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619)
  const out = rows.slice()
  for (let i = out.length - 1; i > 0; i -= 1) {
    seed = Math.imul(seed ^ (seed >>> 13), 1274126177)
    const j = Math.abs(seed) % (i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}
function buildLocalDaily() {
  const pool = musicState.favorites.length ? favoriteTracks.value : musicState.library
  const seed = `${todayLabel.value}|${musicState.favorites.join(',')}|${musicState.library.map((track) => track.id).join(',')}`
  return deterministicShuffle(pool, seed).slice(0, 20).map((track) => ({ track, id: track.sourceId || track.id }))
}
async function loadDaily(force = false) {
  if (dailyBusy.value) return
  if (!force && dailyRows.value.length) return
  dailyBusy.value = true
  dailyReason.value = ''
  try {
    if (musicSettings.neteaseApi) {
      const result = await fetchNeteaseDaily({ api: musicSettings.neteaseApi, cookie: musicSettings.neteaseCookie })
      if (result.rows.length) {
        dailyRows.value = result.rows
        dailySource.value = 'netease'
        dailyReason.value = ''
        return
      }
      dailyReason.value = result.reason || ''
    }
    dailyRows.value = buildLocalDaily()
    dailySource.value = 'local'
    if (!dailyRows.value.length) dailyReason.value = '曲库还是空的，先搜索或导入几首歌'
    else if (!dailyReason.value) dailyReason.value = '按本机收藏和曲库生成，同一天不会乱变'
  } finally {
    dailyBusy.value = false
  }
}
async function playDaily() {
  if (!dailyRows.value.length) {
    await loadDaily(true)
    if (!dailyRows.value.length) return
  }
  const rows = dailyRows.value
  let firstTrack = null
  for (const row of rows) {
    const track = row.track || await collectTrack(row, false)
    if (!track) continue
    if (!firstTrack) firstTrack = track
    else if (!musicState.queue.includes(track.id)) musicState.queue.push(track.id)
  }
  if (firstTrack) {
    playLibraryTrack(firstTrack)
    notify(`每日推荐已开播 · 共 ${rows.length} 首`)
  }
}
async function playDailyRow(row) {
  if (row.track) playLibraryTrack(row.track)
  else await collectTrack(row, true)
}async function submitUrl() {
  const raw = addUrlText.value.trim()
  if (!raw || importing.value) return
  importing.value = true
  let added = 0
  let failed = 0
  try {
    const parsed = resolveInput(raw)
    for (const playlistId of parsed.playlistIds) {
      const rows = await fetchPlaylist(playlistId)
      if (!rows.length) { failed += 1; continue }
      const playlist = musicState.playlists.find((item) => item.name === `网易云歌单 ${playlistId}`) || addPlaylist(`网易云歌单 ${playlistId}`)
      for (const row of rows) {
        const track = addMusicUrl({ ...row, url: row.playUrl || toPlayUrl(row.id), source: 'netease', sourceId: row.id, playlistId: playlist?.id || '' })
        if (track) added += 1
      }
    }
    for (const item of parsed.tracks) {
      let songId = typeof item === 'string' ? item : ''
      if (item && typeof item === 'object' && item.short) songId = await resolveShortLink(item.short)
      if (songId) {
        const info = await fetchSongInfo(songId)
        if (info) {
          const track = addMusicUrl({ ...info, url: info.playUrl || toPlayUrl(info.id), source: 'netease', sourceId: info.id })
          if (track) added += 1
        } else failed += 1
      } else if (item && typeof item === 'object' && item.direct) {
        const track = addMusicUrl({ url: item.direct, name: '在线音频', artist: '未知歌手', source: 'url' })
        if (track) added += 1
        else failed += 1
      }
    }
    if (added) {
      addUrlText.value = ''
      addUrlOpen.value = false
      notify(`已导入 ${added} 首${failed ? `，${failed} 项失败` : ''}`)
    } else {
      notify('没有导入成功，请检查网易云链接或音频直链')
    }
  } catch {
    notify('链接解析失败，请检查网络和链接格式')
  } finally {
    importing.value = false
  }
}
function submitPlaylist() {
  const name = playlistDraft.value.trim()
  if (!name) return
  if (playlistOwnerId.value === 'mine') {
    const playlist = addPlaylist(name)
    if (playlist) activePlaylistId.value = playlist.id
  } else {
    const playlist = addTaPlaylist(playlistOwnerId.value, name)
    if (playlist) taPlaylistId.value = playlist.id
  }
  playlistDraft.value = ''
  playlistOpen.value = false
  notify(`已创建歌单「${name}」`)
}
function selectPlaylistOwner(ownerId) {
  playlistOwnerId.value = ownerId
  taPlaylistId.value = ''
}
function playPlaylist(playlist = activePlaylist.value) {
  if (!playlist) return
  const rows = musicState.library.filter((track) => track.playlistId === playlist.id)
  if (!rows.length) { notify('这个歌单还是空的'); return }
  musicState.queue = rows.slice(1).map((track) => track.id)
  playLibraryTrack(rows[0])
}
function playTaPlaylist(playlist = activeTaPlaylist.value) {
  if (!playlist) return
  const rows = playlist.trackIds.map(trackById).filter(Boolean)
  if (!rows.length) { notify('这个歌单还是空的'); return }
  musicState.queue = rows.slice(1).map((track) => track.id)
  playLibraryTrack(rows[0])
}
function playCurrentPlaylist() {
  if (playlistOwnerId.value === 'mine') playPlaylist(activePlaylist.value)
  else playTaPlaylist(activeTaPlaylist.value)
}
function removePlaylistSafe(playlist) {
  if (!playlist) return
  if (!window.confirm(`删除歌单「${playlist.name}」？歌曲仍会留在曲库。`)) return
  if (playlistOwnerId.value === 'mine') {
    removePlaylist(playlist.id)
    if (activePlaylistId.value === playlist.id) activePlaylistId.value = musicState.playlists[0]?.id || ''
  } else {
    removeTaPlaylist(playlistOwnerId.value, playlist.id)
    if (taPlaylistId.value === playlist.id) taPlaylistId.value = ''
  }
}
function removeCurrentPlaylist() {
  if (playlistOwnerId.value === 'mine') removePlaylistSafe(activePlaylist.value)
  else removePlaylistSafe(activeTaPlaylist.value)
}
function addTrackToCurrentPlaylist(track) {
  if (!track) return
  if (playlistOwnerId.value === 'mine') {
    const playlist = activePlaylist.value || musicState.playlists[0]
    if (!playlist) { playlistOpen.value = true; return }
    setTrackPlaylist(track.id, playlist.id)
    notify(`已收进《${playlist.name}》`)
  } else {
    const playlist = activeTaPlaylist.value || taPlaylists.value[0]
    if (!playlist) { playlistOpen.value = true; return }
    addTrackToTaPlaylist(playlistOwnerId.value, playlist.id, track.id)
    notify(`已收进 ${contactMusicName(playlistOwnerId.value)} 的《${playlist.name}》`)
  }
}
function removeTrackFromPlaylist(track) {
  if (!track) return
  if (playlistOwnerId.value === 'mine') setTrackPlaylist(track.id, '')
  else if (activeTaPlaylist.value) removeTrackFromTaPlaylist(playlistOwnerId.value, activeTaPlaylist.value.id, track.id)
}
function answerInvite(invite, answer) {
  if (!invite) return
  answerMusicInvite(invite.id, answer)
}
function finishTogether() {
  endTogetherListening()
  notify('已结束一起听，之后按自己的播放设置放歌')
}
function openQuotes() {
  quoteOpen.value = true
}
function clearQuotesSafe() {
  if (!window.confirm('清空所有歌词摘句记录？')) return
  clearLyricQuotes()
  notify('歌词摘句已清空')
}
function toggleBatchMode() {
  batchMode.value = !batchMode.value
  selectedIds.value = []
}
function toggleSelected(id) {
  selectedIds.value = selectedIds.value.includes(id)
    ? selectedIds.value.filter((item) => item !== id)
    : [...selectedIds.value, id]
}
async function deleteSelected() {
  if (!selectedIds.value.length) return
  await removeMusicTracks(selectedIds.value)
  selectedIds.value = []
  batchMode.value = false
  notify('已从曲库删除所选歌曲')
}
async function deleteSingle(track) {
  if (!track) return
  if (!window.confirm(`从曲库删除《${track.name}》？`)) return
  await removeMusicTracks(track.id)
}
async function startCleanUnplayable() {
  if (cleanBusy.value) return
  cleanBusy.value = true
  cleanProgress.value = { done: 0, total: 0 }
  try {
    const result = await scanUnplayableNetease((progress) => { cleanProgress.value = progress })
    if (!result.total) { notify('曲库里还没有网易云歌曲'); return }
    if (!result.ok) { notify('探测服务暂时不可用'); return }
    if (!result.removable.length) { notify(`已检测 ${result.probed} 首，没有发现试听片段`); return }
    cleanResult.value = result
    cleanOpen.value = true
  } finally {
    cleanBusy.value = false
  }
}
async function confirmClean() {
  const ids = (cleanResult.value?.removable || []).map((track) => track.id)
  if (!ids.length) return
  await removeMusicTracks(ids)
  cleanOpen.value = false
  cleanResult.value = null
  notify(`已移除 ${ids.length} 首仅有试听片段的歌曲`)
}
function seekFromEvent(event) { seekMusic(Number(event.target.value)) }
function setMode(mode) { setMusicMode(mode) }
function cycleMode() {
  const ids = MUSIC_MODES.map((mode) => mode.id)
  setMode(ids[(ids.indexOf(musicState.mode) + 1) % ids.length])
}
async function openFullPlayer() {
  if (!currentTrack.value && musicState.library.length) playTrack(musicState.library[0].id)
  playerOpen.value = true
  if (currentTrack.value) ensureTrackLyric(currentTrack.value.id)
}
function playFromQueue(track) {
  if (!track) return
  musicState.queue = musicState.queue.filter((id) => id !== track.id)
  playTrack(track.id)
}
function playFromHistory(item) {
  if (item?.trackId) playTrack(item.trackId)
}
function applySleep(minutes) {
  setSleepMinutes(minutes)
  sleepOpen.value = false
  notify(minutes ? `定时 ${minutes} 分钟` : '已取消定时')
}
function sleepEndNow() {
  setSleepEnd(true)
  sleepOpen.value = false
  notify('播完当前这首就停')
}
function clearHistorySafe() {
  if (!window.confirm('清空听歌记录和一起听记录？')) return
  clearMusicHistory()
  notify('听歌记录已清空')
}
function formatDate(ts) {
  try { return new Date(ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) } catch { return '' }
}
function sourceLabel(track) {
  if (!track) return ''
  if (track.source === 'upload') return '本机'
  if (track.source === 'netease' || track.sourceId) return '网易云'
  if (track.source === 'builtin') return '内置'
  return '直链'
}
function parseLyric(text) {
  const lines = []
  for (const raw of String(text || '').split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g)]
    if (!stamps.length) continue
    const body = raw.replace(/\[[^\]]+\]/g, '').trim()
    if (!body) continue
    for (const stamp of stamps) {
      const ms = stamp[3] ? Number(`0.${stamp[3]}`) : 0
      lines.push({ time: Number(stamp[1]) * 60 + Number(stamp[2]) + ms, text: body })
    }
  }
  return lines.sort((a, b) => a.time - b.time)
}
function toggleLyrics() {
  playerLyrics.value = !playerLyrics.value
  if (playerLyrics.value && currentTrack.value) ensureTrackLyric(currentTrack.value.id)
}
function setLyricLineRef(el, index) {
  if (el) lyricLineRefs.value[index] = el
}
function scrollActiveLyric(behavior = 'smooth') {
  const wrap = lyricsWrapRef.value
  const line = lyricLineRefs.value[lyricIndex.value]
  if (!wrap || !line) return
  const wrapRect = wrap.getBoundingClientRect()
  const lineRect = line.getBoundingClientRect()
  const nextTop = Math.max(0, wrap.scrollTop + lineRect.top - wrapRect.top - (wrap.clientHeight - lineRect.height) / 2)
  try {
    wrap.scrollTo({ top: nextTop, behavior })
  } catch {
    wrap.scrollTop = nextTop
  }
}
function saveSettingsNow() {
  settingsOpen.value = false
  notify('音乐设置已保存')
}
function resetSettings() {
  resetMusicSettings()
  notify('音乐设置已恢复默认')
}
function onKeydown(event) {
  const target = event.target
  if (target && /input|textarea|select/i.test(target.tagName)) return
  if (event.code === 'Space') { event.preventDefault(); togglePlay() }
  else if (event.key === 'ArrowLeft') seekMusic(musicState.currentTime - 5)
  else if (event.key === 'ArrowRight') seekMusic(musicState.currentTime + 5)
}
watch(() => currentTrack.value?.id, (id) => {
  if (id && currentTrack.value?.sourceId && !currentTrack.value?.lyric) ensureTrackLyric(id)
})
watch(() => musicState.library.length, () => { if (!dailyRows.value.length) loadDaily() })
watch(playerOpen, (open) => {
  try { document.body.classList.toggle('music-fullscreen-open', Boolean(open)) } catch {}
})
watch([lyricIndex, playerLyrics, playerOpen, () => currentTrack.value?.id], async () => {
  if (!playerOpen.value || !playerLyrics.value) return
  await nextTick()
  requestAnimationFrame(() => scrollActiveLyric())
})
onMounted(() => {
  loadDaily()
  try { document.body.classList.remove('music-fullscreen-open') } catch {}
  window.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  try { document.body.classList.remove('music-fullscreen-open') } catch {}
})</script><template>
  <section class="music-app yx-player">
    <header class="music-hero">
      <div class="music-greet">
        <span class="music-eyebrow">PLAYER</span>
        <h1>音乐</h1>
        <p>{{ playerSub }}</p>
      </div>
      <div class="music-head-actions">
        <button type="button" class="music-text-btn" @click="addUrlOpen = true">添加</button>
        <button type="button" class="music-round-btn" title="歌词摘句记录" aria-label="歌词摘句记录" @click="openQuotes">❞</button>
        <button type="button" class="music-round-btn" title="音源与账号" aria-label="音源与账号" @click="openSourceSettings">♫</button>
        <button type="button" class="music-round-btn" title="播放器设置" aria-label="播放器设置" @click="settingsOpen = true">⋯</button>
      </div>
    </header>

    <nav class="music-tabs" aria-label="音乐页面">
      <button v-for="tab in tabs" :key="tab.id" type="button" :class="{ active: activeTab === tab.id }" @click="setTab(tab.id)">
        {{ tab.label }}<i v-if="tab.count() !== ''">{{ tab.count() }}</i>
      </button>
    </nav>

    <div v-if="notice" class="music-notice">{{ notice }}</div>
    <input ref="fileInput" class="hidden-file" type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac" multiple @change="onFiles" />

    <main class="music-content">
      <section v-if="activeTab === 'find'" class="music-panel">
        <div class="find-search">
          <input v-model="search" type="search" placeholder="歌名或歌手" @keyup.enter="runSearch" />
          <button type="button" :disabled="searchBusy" @click="runSearch">{{ searchBusy ? '搜索中' : '搜索' }}</button>
        </div>

        <button type="button" class="daily-card" @click="playDaily">
          <span class="daily-art">
            <img v-if="dailyRows[0]?.track?.cover || dailyRows[0]?.cover" :src="dailyRows[0]?.track?.cover || dailyRows[0]?.cover" alt="" />
            <template v-else>♫</template>
          </span>
          <span class="daily-copy">
            <strong>每日推荐</strong>
            <small>{{ todayLabel }} · {{ dailyRows.length || (dailyBusy ? '正在取' : 20) }} 首 · {{ dailySource === 'netease' ? '网易云账号' : '本机口味' }}</small>
            <em v-if="dailyReason">{{ dailyReason }}</em>
          </span>
          <span class="daily-play">▶</span>
        </button>
        <div v-if="dailyRows.length" class="daily-strip">
          <button v-for="row in dailyRows.slice(0, 6)" :key="row.id" type="button" @click="playDailyRow(row)">
            <span class="mini-cover"><img v-if="row.track?.cover || row.cover" :src="row.track?.cover || row.cover" alt="" /><template v-else>♪</template></span>
            <span>{{ row.track?.name || row.name }}</span>
            <small>{{ row.track?.artist || row.artist }}</small>
          </button>
        </div>

        <section class="random-card">
          <div class="random-head">
            <div><strong>随机推送</strong><small>掷一个曲风词，从公开接口找一首</small></div>
            <button type="button" :disabled="pushBusy" @click="randomPush">{{ pushBusy ? '找歌中' : '推一首' }}</button>
          </div>
          <div class="scope-chips">
            <button type="button" :class="{ on: pushSource === 'web' }" @click="pushSource = 'web'">全网找</button>
            <button type="button" :class="{ on: pushSource === 'library' }" @click="pushSource = 'library'">曲库</button>
            <button type="button" :class="{ on: pushSource === 'favorites' }" @click="pushSource = 'favorites'">收藏</button>
          </div>
        </section>

        <div v-if="searchNotice" class="music-empty compact">{{ searchNotice }}</div>
        <div v-if="searchRows.length" class="track-list">
          <article v-for="row in searchRows" :key="row.id" class="track-row">
            <button type="button" class="track-main" @click="collectTrack(row, true)">
              <span class="track-art"><img v-if="row.cover" :src="row.cover" alt="" /><template v-else>♪</template></span>
              <span class="track-copy"><strong>{{ row.name }}</strong><small>{{ row.artist }}</small></span>
              <time>{{ row.duration ? formatMusicTime(row.duration) : '—' }}</time>
            </button>
            <div class="track-actions">
              <button type="button" title="只收不播" @click="collectTrack(row, false)">收</button>
            </div>
          </article>
        </div>
      </section>

      <section v-else-if="activeTab === 'library'" class="music-panel">
        <div class="music-tools">
          <button type="button" @click="chooseFiles">添加歌曲</button>
          <button type="button" @click="addUrlOpen = true">粘贴链接</button>
          <button type="button" :class="{ active: batchMode }" @click="toggleBatchMode">{{ batchMode ? '结束管理' : '批量管理' }}</button>
          <button type="button" :disabled="cleanBusy" @click="startCleanUnplayable">{{ cleanBusy ? `检测 ${cleanProgress.done}/${cleanProgress.total}` : '去掉会员歌' }}</button>
        </div>
        <div class="library-bar">
          <input v-model="librarySearch" type="search" placeholder="在曲库里搜索" />
          <div class="scope-chips">
            <button type="button" :class="{ on: librarySort === 'added' }" @click="librarySort = 'added'">本来的顺序</button>
            <button type="button" :class="{ on: librarySort === 'name' }" @click="librarySort = 'name'">歌名</button>
            <button type="button" :class="{ on: librarySort === 'artist' }" @click="librarySort = 'artist'">歌手</button>
          </div>
        </div>
        <div v-if="sortedLibrary.length" class="track-list">
          <article v-for="track in sortedLibrary" :key="track.id" class="track-row" :class="{ playing: musicState.currentId === track.id, selected: selectedIds.includes(track.id) }">
            <button v-if="batchMode" type="button" class="track-check" :class="{ active: selectedIds.includes(track.id) }" @click="toggleSelected(track.id)">{{ selectedIds.includes(track.id) ? '✓' : '' }}</button>
            <button type="button" class="track-main" @click="batchMode ? toggleSelected(track.id) : playLibraryTrack(track)">
              <span class="track-art"><img v-if="track.cover" :src="track.cover" alt="" /><template v-else>{{ musicState.currentId === track.id && musicState.playing ? '❚❚' : '♪' }}</template></span>
              <span class="track-copy"><strong>{{ track.name }}</strong><small>{{ track.artist }} · {{ sourceLabel(track) }}<template v-if="track.playlistId"> · {{ musicState.playlists.find((item) => item.id === track.playlistId)?.name }}</template></small></span>
              <time>{{ formatMusicTime(track.duration) }}</time>
            </button>
            <div v-if="!batchMode" class="track-actions">
              <button type="button" :class="{ liked: musicState.favorites.includes(track.id) }" title="收藏" @click="toggleFavorite(track.id)">♥</button>
              <button type="button" title="下一首播" @click="enqueueTrack(track.id)">＋</button>
              <button type="button" title="收进当前歌单" @click="addTrackToCurrentPlaylist(track)">♫</button>
              <button type="button" class="danger" title="删除" @click="deleteSingle(track)">×</button>
            </div>
          </article>
        </div>
        <div v-else class="music-empty">曲库还是空的。去「发现」搜一首，或从本机添加音乐。</div>
        <div v-if="batchMode" class="batch-bar">
          <span>已选 {{ selectedIds.length }} 首</span>
          <button type="button" :disabled="!selectedIds.length" @click="deleteSelected">从曲库删除</button>
        </div>
      </section>      <section v-else-if="activeTab === 'playlists'" class="music-panel">
        <div class="scope-chips playlist-owner-chips">
          <button type="button" :class="{ on: playlistOwnerId === 'mine' }" @click="selectPlaylistOwner('mine')">我的歌单</button>
          <button v-for="contact in favoriteContacts" :key="contact.id" type="button" :class="{ on: playlistOwnerId === contact.id }" @click="selectPlaylistOwner(contact.id)">{{ contactDisplayName(contact) }} 的歌单</button>
        </div>
        <div class="scope-chips playlist-chips">
          <template v-if="playlistOwnerId === 'mine'">
            <button v-for="playlist in musicState.playlists" :key="playlist.id" type="button" :class="{ on: activePlaylist?.id === playlist.id }" @click="activePlaylistId = playlist.id">{{ playlist.name }}</button>
          </template>
          <template v-else>
            <button v-for="playlist in taPlaylists" :key="playlist.id" type="button" :class="{ on: activeTaPlaylist?.id === playlist.id }" @click="taPlaylistId = playlist.id">{{ playlist.name }}</button>
          </template>
          <button type="button" class="new-chip" @click="playlistOpen = true">＋ 新建</button>
        </div>
        <div v-if="(playlistOwnerId === 'mine' ? activePlaylist : activeTaPlaylist)" class="playlist-detail">
          <header>
            <div><strong>{{ playlistOwnerName }} · {{ currentPlaylistName }}</strong><small>{{ (playlistOwnerId === 'mine' ? activePlaylistTracks : activeTaPlaylistTracks).length }} 首</small></div>
            <div class="playlist-actions">
              <button type="button" @click="playCurrentPlaylist">播放全部</button>
              <button type="button" class="danger" @click="removeCurrentPlaylist">删除歌单</button>
            </div>
          </header>
          <div v-if="(playlistOwnerId === 'mine' ? activePlaylistTracks : activeTaPlaylistTracks).length" class="track-list">
            <article v-for="track in (playlistOwnerId === 'mine' ? activePlaylistTracks : activeTaPlaylistTracks)" :key="track.id" class="track-row">
              <button type="button" class="track-main" @click="playLibraryTrack(track)">
                <span class="track-art"><img v-if="track.cover" :src="track.cover" alt="" /><template v-else>♪</template></span>
                <span class="track-copy"><strong>{{ track.name }}</strong><small>{{ track.artist }}</small></span>
                <time>{{ formatMusicTime(track.duration) }}</time>
              </button>
              <div class="track-actions"><button type="button" title="移出歌单" @click="removeTrackFromPlaylist(track)">移出</button></div>
            </article>
          </div>
          <div v-else class="music-empty">{{ playlistOwnerId === 'mine' ? '这个歌单还是空的。在曲库里点「♫」收进来。' : `${contactMusicName(playlistOwnerId)} 还没有把歌收进这里。` }}</div>
        </div>
        <div v-else class="music-empty">{{ playlistOwnerId === 'mine' ? '还没有歌单。点上方「新建」创建一份。' : `${contactMusicName(playlistOwnerId)} 还没有歌单。` }}</div>
      </section>

      <section v-else-if="activeTab === 'favorites'" class="music-panel">
        <div class="scope-chips">
          <button type="button" :class="{ on: favoriteWho === 'mine' }" @click="favoriteWho = 'mine'">我的</button>
          <button v-for="contact in favoriteContacts" :key="contact.id" type="button" :class="{ on: favoriteWho === contact.id }" @click="favoriteWho = contact.id">{{ contactDisplayName(contact) }} 的收藏</button>
        </div>
        <div class="track-list">
          <article v-for="track in (favoriteWho === 'mine' ? favoriteTracks : taFavoriteTracks)" :key="track.id" class="track-row">
            <button type="button" class="track-main" @click="playLibraryTrack(track)">
              <span class="track-art"><img v-if="track.cover" :src="track.cover" alt="" /><template v-else>♪</template></span>
              <span class="track-copy"><strong>{{ track.name }}</strong><small>{{ track.artist }}</small></span>
              <time>{{ formatMusicTime(track.duration) }}</time>
            </button>
            <div v-if="favoriteWho === 'mine'" class="track-actions"><button type="button" class="liked" @click="toggleFavorite(track.id)">♥</button></div>
          </article>
          <div v-if="!(favoriteWho === 'mine' ? favoriteTracks : taFavoriteTracks).length" class="music-empty">{{ favoriteWho === 'mine' ? '还没有收藏歌曲' : `${favoriteOwnerName} 还没有收藏歌曲` }}</div>
        </div>
      </section>

      <section v-else class="music-panel">
        <div class="listen-stats">
          <div><b>{{ listeningStats.plays }}</b><span>听过的记录</span></div>
          <div><b>{{ listeningStats.unique }}</b><span>不同的歌</span></div>
          <div><b>{{ musicState.lyricQuotes.length }}</b><span>歌词摘句</span></div>
        </div>

        <div v-if="currentTogetherName" class="together-current">
          <span>正在一起听</span>
          <strong>{{ currentTogetherName }}</strong>
          <button type="button" @click="finishTogether">一个人听</button>
        </div>

        <div class="section-head"><strong>等你回话的邀请</strong><small>{{ pendingInvites.length }} 条</small></div>
        <div v-if="pendingInvites.length" class="invite-list pending-invites">
          <article v-for="invite in pendingInvites" :key="invite.id">
            <div class="invite-main">
              <span>{{ contactMusicName(invite.cid) }} 想和你一起听</span>
              <strong>{{ invite.trackName }}</strong>
              <small>{{ invite.artist || '未知歌手' }} · {{ formatDate(invite.ts) }}</small>
            </div>
            <div class="invite-answer">
              <button type="button" class="primary" @click="answerInvite(invite, 'accepted')">答应</button>
              <button type="button" @click="answerInvite(invite, 'later')">等会儿</button>
              <button type="button" @click="answerInvite(invite, 'declined')">拒绝</button>
            </div>
          </article>
        </div>
        <div v-else class="music-empty compact">现在没有等你回话的邀请。</div>

        <div class="section-head"><strong>一起听记录</strong><button type="button" @click="clearHistorySafe">清空记录</button></div>
        <div v-if="recentInvites.length" class="invite-list">
          <article v-for="item in recentInvites" :key="item.id">
            <button type="button" class="invite-main" @click="playFromHistory(item)">
              <span>{{ item.triggerType || '一起听' }}{{ item.cid ? ' · ' + contactMusicName(item.cid) : '' }}</span>
              <strong>{{ item.trackName }}</strong>
              <small>{{ item.artist || '未知歌手' }} · {{ formatDate(item.ts) }}</small>
            </button>
            <button type="button" class="invite-play" @click="playFromHistory(item)">▶</button>
          </article>
        </div>
        <div v-else class="music-empty">还没有一起听记录。开始播放后，联系人可能会来邀你一起听。</div>
      </section>
    </main>

    <div v-if="currentTrack" class="player-dock">
      <button type="button" class="dock-main" @click="openFullPlayer">
        <span class="dock-art" :class="{ spinning: musicState.playing }"><img v-if="currentTrack.cover" :src="currentTrack.cover" alt="" /><template v-else>♪</template></span>
        <span class="dock-copy"><strong>{{ currentTrack.name }}</strong><small>{{ currentTrack.artist }}</small></span>
      </button>
      <div class="dock-progress">
        <span>{{ formatMusicTime(musicState.currentTime) }}</span>
        <input type="range" min="0" :max="musicState.duration || 1" step="0.01" :value="musicState.currentTime" :style="{ '--p': progressPercent + '%' }" @input="seekFromEvent" />
        <span>{{ formatMusicTime(musicState.duration) }}</span>
      </div>
      <div class="dock-controls">
        <button type="button" :title="currentMode.label" @click="cycleMode">{{ currentMode.icon }}</button>
        <button type="button" @click="playPrev">‹</button>
        <button type="button" class="dock-play" @click="togglePlay">{{ musicState.playing ? '❚❚' : '▶' }}</button>
        <button type="button" @click="playNext">›</button>
        <button type="button" :class="{ liked: currentFavorite }" @click="toggleFavorite(currentTrack.id)">♥</button>
      </div>
    </div>

    <transition name="music-pop">
      <div v-if="playerOpen" class="player-full">
        <header class="player-full-bar">
          <button type="button" class="player-full-back" @click="playerOpen = false">⌄</button>
          <button type="button" @click="playerOpen = false; setTab('library')">曲库</button>
          <span></span>
          <button type="button" :class="{ on: playerLyrics }" @click="toggleLyrics">歌词</button>
          <button type="button" @click="queueOpen = true">队列</button>
          <button type="button" @click="sleepOpen = true">定时</button>
          <button type="button" :class="{ liked: currentFavorite }" @click="currentTrack && toggleFavorite(currentTrack.id)">♥</button>
        </header>
        <div class="player-full-stage">
          <div v-if="!playerLyrics" class="full-cover-wrap">
            <div class="full-cover" :class="{ spinning: musicState.playing }">
              <img v-if="currentTrack?.cover" :src="currentTrack.cover" alt="" />
              <span v-else>♪</span>
            </div>
            <h2>{{ currentTrack?.name || '还没有在放的歌' }}</h2>
            <p>{{ currentTrack?.artist || '去发现搜一首' }}</p>
          </div>
          <div v-else ref="lyricsWrapRef" class="lyrics-wrap">
            <div v-if="lyricLines.length" class="lyrics-lines">
              <p v-for="(line, index) in lyricLines" :ref="(el) => setLyricLineRef(el, index)" :key="`${line.time}-${index}`" :class="{ active: index === lyricIndex }" @click="seekMusic(line.time)">{{ line.text }}</p>
            </div>
            <div v-else class="music-empty">{{ musicState.lyricLoading === currentTrack?.id ? '正在取歌词…' : currentTrack?.sourceId ? '这首还没有可取到的歌词' : '这首没有在线歌词' }}</div>
          </div>
        </div>
        <div v-if="nextTracks.length" class="up-next">
          <span>接下来</span>
          <button v-for="track in nextTracks" :key="track.id" type="button" @click="playFromQueue(track)">
            <img v-if="track.cover" :src="track.cover" alt="" /><template v-else>♪</template>
            <span>{{ track.name }}</span>
            <small>{{ track.artist }}</small>
          </button>
        </div>
        <div class="full-progress">
          <span>{{ formatMusicTime(musicState.currentTime) }}</span>
          <input type="range" min="0" :max="musicState.duration || 1" step="0.01" :value="musicState.currentTime" :style="{ '--p': progressPercent + '%' }" @input="seekFromEvent" />
          <span>{{ formatMusicTime(musicState.duration) }}</span>
        </div>
        <div class="full-controls">
          <button type="button" @click="cycleMode" :title="currentMode.label">{{ currentMode.icon }}</button>
          <button type="button" class="full-prev" @click="playPrev">‹</button>
          <button type="button" class="full-play" @click="togglePlay">{{ musicState.playing ? '❚❚' : '▶' }}</button>
          <button type="button" class="full-next" @click="playNext">›</button>
          <button type="button" @click="currentTrack && toggleFavorite(currentTrack.id)" :class="{ liked: currentFavorite }">♥</button>
        </div>
        <div class="volume-row">
          <span>音量</span>
          <input :value="musicSettings.volume" type="range" min="0" max="100" step="1" :style="{ '--p': musicSettings.volume + '%' }" @input="setMusicVolume($event.target.value)" />
          <b>{{ musicSettings.volume }}%</b>
        </div>
      </div>
    </transition>    <transition name="music-pop">
      <div v-if="addUrlOpen" class="music-modal-layer" @click.self="addUrlOpen = false">
        <div class="music-modal">
          <header><strong>添加歌曲</strong><button type="button" @click="addUrlOpen = false">×</button></header>
          <button type="button" class="add-file-row" @click="chooseFiles">从这台设备选音频文件</button>
          <p class="modal-note">也可以粘贴网易云单曲、歌单或音频直链，一行一条。</p>
          <textarea v-model="addUrlText" rows="5" placeholder="https://music.163.com/#/song?id=...&#10;https://music.163.com/playlist?id=...&#10;https://example.com/audio.mp3"></textarea>
          <div class="modal-actions"><button type="button" @click="addUrlOpen = false">取消</button><button type="button" class="primary" :disabled="importing" @click="submitUrl">{{ importing ? '解析中…' : '导入' }}</button></div>
        </div>
      </div>
    </transition>

    <transition name="music-pop">
      <div v-if="playlistOpen" class="music-modal-layer" @click.self="playlistOpen = false">
        <div class="music-modal small-modal">
          <header><strong>新建歌单</strong><button type="button" @click="playlistOpen = false">×</button></header>
          <input v-model="playlistDraft" class="modal-input" type="text" maxlength="30" placeholder="歌单名称" @keyup.enter="submitPlaylist" />
          <div class="modal-actions"><button type="button" @click="playlistOpen = false">取消</button><button type="button" class="primary" @click="submitPlaylist">创建</button></div>
        </div>
      </div>
    </transition>

    <transition name="music-pop">
      <div v-if="queueOpen" class="music-modal-layer" @click.self="queueOpen = false">
        <div class="music-modal">
          <header><strong>接下来</strong><button type="button" @click="queueOpen = false">×</button></header>
          <p class="modal-note">当前模式：{{ currentMode.icon }} {{ currentMode.label }}</p>
          <div class="queue-list">
            <article v-for="track in queueTracks" :key="track.id">
              <button type="button" class="queue-main" @click="playFromQueue(track)">
                <span class="mini-cover"><img v-if="track.cover" :src="track.cover" alt="" /><template v-else>♪</template></span>
                <span><strong>{{ track.name }}</strong><small>{{ track.artist }}</small></span>
              </button>
              <button type="button" @click="removeQueueTrack(track.id)">×</button>
            </article>
            <div v-if="!queueTracks.length" class="music-empty compact">队列是空的</div>
          </div>
          <div class="modal-actions"><button type="button" @click="clearMusicQueue">清空队列</button><button type="button" class="primary" @click="queueOpen = false">关闭</button></div>
        </div>
      </div>
    </transition>

    <transition name="music-pop">
      <div v-if="sleepOpen" class="music-modal-layer" @click.self="sleepOpen = false">
        <div class="music-modal small-modal">
          <header><strong>定时停止</strong><button type="button" @click="sleepOpen = false">×</button></header>
          <div class="sleep-options">
            <button type="button" @click="applySleep(0)">取消定时</button>
            <button type="button" @click="applySleep(15)">15 分钟</button>
            <button type="button" @click="applySleep(30)">30 分钟</button>
            <button type="button" @click="applySleep(60)">60 分钟</button>
            <button type="button" @click="sleepEndNow">播完这首就停</button>
          </div>
          <p class="modal-note">{{ musicState.sleepAt ? `将在 ${new Date(musicState.sleepAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })} 暂停` : musicState.sleepEnd ? '当前设置为播完这首就停' : '现在没有定时' }}</p>
        </div>
      </div>
    </transition>

    <transition name="music-pop">
      <div v-if="quoteOpen" class="music-modal-layer" @click.self="quoteOpen = false">
        <div class="music-modal quote-modal">
          <header><strong>歌词摘句记录</strong><button type="button" @click="quoteOpen = false">×</button></header>
          <div v-if="musicState.lyricQuotes.length" class="quote-list">
            <article v-for="quote in musicState.lyricQuotes" :key="quote.id">
              <div class="quote-meta"><span>{{ contactMusicName(quote.cid) }}</span><time>{{ formatDate(quote.ts) }}</time></div>
              <p>{{ quote.text }}</p>
              <small>摘自《{{ quote.trackName }}》</small>
              <button type="button" @click="playTrack(quote.trackId)">去听这首</button>
            </article>
          </div>
          <div v-else class="music-empty compact">还没有歌词摘句。联系人会在听歌时偶尔从歌词里摘几句。</div>
          <div class="modal-actions">
            <button type="button" :disabled="!musicState.lyricQuotes.length" @click="clearQuotesSafe">清空摘句</button>
            <button type="button" class="primary" @click="quoteOpen = false">关闭</button>
          </div>
        </div>
      </div>
    </transition>

    <transition name="music-pop">
      <div v-if="settingsOpen" class="music-modal-layer" @click.self="settingsOpen = false">
        <div class="music-modal settings-modal">
          <header><strong>播放器设置</strong><button type="button" @click="settingsOpen = false">×</button></header>
          <nav class="settings-tabs">
            <button v-for="item in [['companion','陪伴'],['perms','TA 的行为'],['play','播放'],['account','账号'],['more','其他']]" :key="item[0]" type="button" :class="{ on: settingsTab === item[0] }" @click="settingsTab = item[0]">{{ item[1] }}</button>
          </nav>
          <div v-if="settingsTab === 'companion'" class="setting-pane">
            <label class="setting-line"><span>悬浮播放小框</span><input v-model="musicSettings.floatEnabled" type="checkbox" /></label>
            <label class="setting-line"><span>小框不透明度</span><span class="range-line"><input v-model.number="musicSettings.floatOpacity" type="range" min="20" max="100" /><b>{{ musicSettings.floatOpacity }}%</b></span></label>
                        <ProbabilityField v-model="musicSettings.requestChance" v-model:random-value="musicSettings.requestChanceRandom" label="联系人邀你一起听概率（%）" :max="30" />
            <ProbabilityField v-model="musicSettings.listenAcceptChance" v-model:random-value="musicSettings.listenAcceptChanceRandom" label="联系人接受一起听邀请概率（%）" />
            <label class="setting-line"><span>邀请冷却</span><select v-model.number="musicSettings.cooldownMinutes"><option :value="0">无冷却</option><option :value="5">5 分钟</option><option :value="10">10 分钟</option></select></label>
            <label class="setting-line"><span>联系人播放模式</span><select v-model="musicSettings.taMode"><option v-for="mode in MUSIC_MODES" :key="mode.id" :value="mode.id">{{ mode.label }}</option><option value="random">完全随机</option></select></label>
          </div>
          <div v-else-if="settingsTab === 'perms'" class="setting-pane">
            <label class="setting-line"><span>允许联系人直接在聊天推歌</span><input v-model="musicSettings.taPushEnabled" type="checkbox" /></label>
            <ProbabilityField v-model="musicSettings.taPushChance" v-model:random-value="musicSettings.taPushChanceRandom" label="联系人直接推歌概率（%）" :disabled="!musicSettings.taPushEnabled" />
            <ProbabilityField v-model="musicSettings.taReserveChance" v-model:random-value="musicSettings.taReserveChanceRandom" label="联系人把歌排进队列（%）" />
            <ProbabilityField v-model="musicSettings.taNextChance" v-model:random-value="musicSettings.taNextChanceRandom" label="联系人自主选歌切歌（%）" />
            <ProbabilityField v-model="musicSettings.taRandomChance" v-model:random-value="musicSettings.taRandomChanceRandom" label="联系人随机选歌（%）" />
            <ProbabilityField v-model="musicSettings.taModeChance" v-model:random-value="musicSettings.taModeChanceRandom" label="联系人自主选择播放模式（%）" />
            <ProbabilityField v-model="musicSettings.taFavoriteChance" v-model:random-value="musicSettings.taFavoriteChanceRandom" label="联系人收藏歌曲（%）" />
            <ProbabilityField v-model="musicSettings.lyricChance" v-model:random-value="musicSettings.lyricChanceRandom" label="联系人歌词摘句（%）" />
            <label class="setting-line"><span>每次最多摘几句</span><select v-model.number="musicSettings.lyricMax"><option :value="1">1 句</option><option :value="2">2 句</option><option :value="3">3 句</option><option :value="4">4 句</option></select></label>
            <label class="setting-line"><span>暂停再恢复</span><input v-model="musicSettings.taPauseEnabled" type="checkbox" /></label>
            <ProbabilityField v-model="musicSettings.taPauseChance" v-model:random-value="musicSettings.taPauseChanceRandom" label="暂停概率（%）" :disabled="!musicSettings.taPauseEnabled" />
          </div>
          <div v-else-if="settingsTab === 'play'" class="setting-pane">
            <label class="setting-line"><span>我的播放模式</span><select :value="musicState.mode" @change="setMode($event.target.value)"><option v-for="mode in MUSIC_MODES" :key="mode.id" :value="mode.id">{{ mode.label }}</option></select></label>
            <label class="setting-line"><span>音量</span><span class="range-line"><input :value="musicSettings.volume" type="range" min="0" max="100" @input="setMusicVolume($event.target.value)" /><b>{{ musicSettings.volume }}%</b></span></label>
            <p class="modal-note">电脑上可按空格播放/暂停，按左右方向键各退/进 5 秒。</p>
          </div>
          <div v-else-if="settingsTab === 'account'" class="setting-pane">
            <label class="setting-field"><span>网易云接口地址</span><input v-model="musicSettings.neteaseApi" type="url" placeholder="https://你的接口地址" /></label>
            <label class="setting-field"><span>MUSIC_U Cookie</span><input v-model="musicSettings.neteaseCookie" type="password" placeholder="只存在这台设备上" /></label>
            <p class="modal-note">不填接口也能搜歌、播放免费歌和使用本机每日推荐。填了接口并登录后，每日推荐会优先读取网易云账号那一份。</p>
            <button type="button" class="soft-action" @click="loadDaily(true)">重新取今天的每日推荐</button>
          </div>
          <div v-else class="setting-pane">
            <p class="modal-note">曲库、歌单、收藏和一起听记录都保存在这台设备上。删除曲库歌曲不会影响账号平台。</p>
            <button type="button" class="soft-action danger" @click="clearHistorySafe">清空听歌记录</button>
          </div>
          <div class="modal-actions"><button type="button" @click="resetSettings">恢复默认</button><button type="button" class="primary" @click="saveSettingsNow">保存</button></div>
        </div>
      </div>
    </transition>

    <transition name="music-pop">
      <div v-if="cleanOpen" class="music-modal-layer" @click.self="cleanOpen = false">
        <div class="music-modal">
          <header><strong>去掉会员歌</strong><button type="button" @click="cleanOpen = false">×</button></header>
          <p class="modal-note">发现 {{ cleanResult?.removable?.length || 0 }} 首只有试听片段的歌，可以一次移除。</p>
          <div class="clean-list">
            <article v-for="track in (cleanResult?.removable || []).slice(0, 20)" :key="track.id">
              <span class="mini-cover"><img v-if="track.cover" :src="track.cover" alt="" /><template v-else>♪</template></span>
              <span><strong>{{ track.name }}</strong><small>{{ track.artist }}</small></span>
            </article>
          </div>
          <div class="modal-actions"><button type="button" @click="cleanOpen = false">取消</button><button type="button" class="primary" @click="confirmClean">移除 {{ cleanResult?.removable?.length || 0 }} 首</button></div>
        </div>
      </div>
    </transition>
  </section>
</template><style scoped>
:global(body.music-fullscreen-open .app-topbar){display:none!important}
.music-app{--music-line:var(--theme-border-soft);position:relative;max-width:760px;margin:0 auto;padding:0 14px 110px;color:var(--theme-text)}
.music-hero{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;padding:14px 4px 8px}
.music-eyebrow{font-size:10px;letter-spacing:.24em;color:var(--theme-muted)}
.music-greet h1{margin:3px 0;font-size:29px;line-height:1.05;font-weight:600;letter-spacing:-.04em;color:var(--theme-text-strong)}
.music-greet p{max-width:440px;margin:0;color:var(--theme-muted);font-size:10.5px;line-height:1.55}
.music-head-actions{display:flex;align-items:center;gap:7px}.music-text-btn,.music-round-btn{border:1px solid var(--music-line);background:var(--theme-soft);color:var(--theme-text);cursor:pointer;font-weight:700}.music-text-btn{min-height:34px;padding:0 10px;border-radius:10px;font-size:10px}.music-round-btn{width:34px;height:34px;border:0;border-radius:0;background:transparent;box-shadow:none;font-size:16px}
.music-tabs{display:flex;justify-content:space-between;margin-top:4px;padding:0 2px;border-bottom:1px solid var(--music-line);overflow-x:auto;scrollbar-width:none}.music-tabs::-webkit-scrollbar{display:none}.music-tabs button{flex:1;min-width:62px;height:44px;padding:0 2px;border:0;border-bottom:2px solid transparent;background:none;color:var(--theme-muted);font-size:11px;font-weight:600;letter-spacing:.06em;cursor:pointer;white-space:nowrap}.music-tabs button.active{border-bottom-color:var(--theme-primary);color:var(--theme-text-strong)}.music-tabs i{margin-left:4px;font-style:normal;font-size:9.5px;font-weight:500;color:var(--theme-muted)}
.music-notice{margin:9px 0;padding:8px 11px;border-radius:10px;background:var(--theme-soft);color:var(--theme-accent);font-size:10px}.hidden-file{display:none}.music-content{min-width:0}.music-panel{display:flex;flex-direction:column;gap:11px;padding-top:13px}
.find-search{display:flex;gap:8px}.find-search input{flex:1;min-width:0;height:40px;padding:0 12px;border:1px solid var(--music-line);border-radius:13px;background:var(--theme-surface);color:var(--theme-text);font:inherit;font-size:11px;outline:none}.find-search button,.music-tools button,.playlist-actions button,.section-head button,.soft-action,.daily-play{min-height:36px;padding:0 13px;border:1px solid var(--music-line);border-radius:11px;background:var(--theme-soft);color:var(--theme-text);font-size:10px;font-weight:700;cursor:pointer}
.daily-card{display:flex;align-items:center;gap:14px;width:100%;padding:10px 0;border:0;background:none;color:inherit;text-align:left;cursor:pointer}.daily-art{flex:none;width:88px;height:88px;display:grid;place-items:center;border-radius:15px;overflow:hidden;background:var(--theme-soft);color:var(--theme-primary);font-size:28px;box-shadow:0 14px 28px -22px rgba(0,0,0,.55)}.daily-art img{width:100%;height:100%;object-fit:cover}.daily-copy{flex:1;min-width:0;display:flex;flex-direction:column;gap:5px}.daily-copy strong{font-family:var(--theme-serif,serif);font-size:23px;font-weight:500;color:var(--theme-text-strong)}.daily-copy small{color:var(--theme-muted);font-size:10px}.daily-copy em{color:var(--theme-muted);font-size:9px;font-style:normal;line-height:1.45}.daily-play{flex:none;min-width:42px;padding:0 10px}
.daily-strip{display:grid;grid-auto-flow:column;grid-auto-columns:104px;gap:10px;overflow-x:auto;padding-bottom:4px;scrollbar-width:none}.daily-strip::-webkit-scrollbar{display:none}.daily-strip button{display:flex;flex-direction:column;gap:5px;padding:0;border:0;background:none;color:var(--theme-text);text-align:left;cursor:pointer}.daily-strip button>span:nth-child(2){overflow:hidden;font-size:10.5px;font-weight:700;text-overflow:ellipsis;white-space:nowrap}.daily-strip small{overflow:hidden;color:var(--theme-muted);font-size:9px;text-overflow:ellipsis;white-space:nowrap}.mini-cover{width:100%;aspect-ratio:1;display:grid;place-items:center;border-radius:12px;overflow:hidden;background:var(--theme-soft);color:var(--theme-primary)}.mini-cover img{width:100%;height:100%;object-fit:cover}
.random-card{display:flex;flex-direction:column;gap:16px;padding:16px 0;border-top:1px solid var(--music-line);border-bottom:1px solid var(--music-line)}.random-head{display:flex;align-items:center;justify-content:space-between;gap:12px}.random-head>div{display:flex;flex-direction:column;gap:3px}.random-head strong{font-size:13px}.random-head small{color:var(--theme-muted);font-size:9px}.random-head button{min-height:34px;padding:0 14px;border:1px solid var(--music-line);border-radius:999px;background:var(--theme-surface);color:var(--theme-text);font-size:10px;font-weight:700;cursor:pointer}
.scope-chips{display:flex;flex-wrap:wrap;gap:8px;padding-top:2px}.scope-chips button{min-height:30px;padding:0 10px;border:1px solid var(--music-line);border-radius:999px;background:var(--theme-soft);color:var(--theme-muted);font-size:9.5px;cursor:pointer}.scope-chips button.on{border-color:var(--theme-primary);background:var(--theme-primary);color:var(--theme-inverse)}
.music-tools{display:flex;flex-wrap:wrap;gap:6px}.music-tools button.active{border-color:var(--theme-primary);background:var(--theme-primary);color:var(--theme-inverse)}.library-bar{display:flex;flex-direction:column;gap:8px}.library-bar>input{height:37px;padding:0 11px;border:1px solid var(--music-line);border-radius:11px;background:var(--theme-surface);color:var(--theme-text);font:inherit;font-size:10.5px}
.track-list{display:flex;flex-direction:column;gap:6px}.track-row{display:flex;align-items:center;gap:6px;min-width:0;padding:7px;border:1px solid var(--music-line);border-radius:13px;background:var(--theme-surface)}.track-row.playing{border-color:var(--theme-primary);background:var(--theme-soft)}.track-row.selected{background:var(--theme-soft)}.track-main{flex:1;min-width:0;display:flex;align-items:center;gap:9px;padding:0;border:0;background:none;color:var(--theme-text);text-align:left;cursor:pointer}.track-art{flex:none;width:42px;height:42px;display:grid;place-items:center;border-radius:50%;overflow:hidden;background:var(--theme-soft);color:var(--theme-primary);font-size:13px}.track-art img{width:100%;height:100%;object-fit:cover}.track-copy{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}.track-copy strong{overflow:hidden;font-size:11.5px;font-weight:700;color:var(--theme-text-strong);text-overflow:ellipsis;white-space:nowrap}.track-copy small{overflow:hidden;color:var(--theme-muted);font-size:9px;text-overflow:ellipsis;white-space:nowrap}.track-main time{flex:none;color:var(--theme-muted);font-size:9px;font-variant-numeric:tabular-nums}
.track-actions{flex:none;display:flex;gap:2px}.track-actions button{min-width:25px;height:27px;padding:0 5px;border:0;border-radius:8px;background:none;color:var(--theme-muted);font-size:11px;cursor:pointer}.track-actions button:hover{background:var(--theme-soft);color:var(--theme-primary)}.track-actions button.liked,.liked{color:#d85862}.track-actions .danger{color:var(--theme-accent-warm)}.track-check{flex:none;width:24px;height:24px;padding:0;border:1px solid var(--theme-border);border-radius:50%;background:var(--theme-surface);color:var(--theme-inverse)}.track-check.active{border-color:var(--theme-primary);background:var(--theme-primary)}
.batch-bar{position:sticky;bottom:92px;z-index:8;display:flex;align-items:center;justify-content:space-between;padding:9px 11px;border:1px solid var(--music-line);border-radius:12px;background:var(--theme-surface);font-size:10px}.batch-bar button{min-height:32px;padding:0 10px;border:1px solid var(--music-line);border-radius:9px;background:var(--theme-soft);color:var(--theme-text)}
.playlist-chips{margin-bottom:2px}.new-chip{border-style:dashed!important}.playlist-detail{display:flex;flex-direction:column;gap:9px}.playlist-detail>header{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid var(--music-line)}.playlist-detail>header>div:first-child{display:flex;flex-direction:column;gap:2px}.playlist-detail strong{font-size:13px}.playlist-detail small{color:var(--theme-muted);font-size:9px}.playlist-actions{display:flex;gap:5px}.playlist-actions .danger{color:var(--theme-accent-warm)}
.listen-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.listen-stats>div{padding:13px 8px;border:1px solid var(--music-line);border-radius:13px;background:var(--theme-surface);text-align:center}.listen-stats b{display:block;font-size:20px;font-weight:500}.listen-stats span{color:var(--theme-muted);font-size:9px}.section-head{display:flex;align-items:center;justify-content:space-between;padding:14px 0 4px;border-top:1px solid var(--music-line)}.section-head strong{font-size:13px}.section-head button{border:0;background:none;color:var(--theme-muted)}
.invite-list{display:flex;flex-direction:column;gap:6px}.invite-list article{display:flex;align-items:center;gap:8px;padding:9px;border:1px solid var(--music-line);border-radius:12px;background:var(--theme-surface)}.invite-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px;border:0;background:none;color:var(--theme-text);text-align:left}.invite-main>span{color:var(--theme-primary);font-size:8.5px}.invite-main strong{overflow:hidden;font-size:11px;text-overflow:ellipsis;white-space:nowrap}.invite-main small{color:var(--theme-muted);font-size:8.5px}.invite-play{width:30px;height:30px;border:1px solid var(--music-line);border-radius:50%;background:var(--theme-soft);color:var(--theme-text)}
.music-empty{display:grid;place-items:center;min-height:120px;padding:20px;border:1px dashed var(--music-line);border-radius:14px;color:var(--theme-muted);font-size:10px;text-align:center;line-height:1.7}.music-empty.compact{min-height:76px}
.player-dock{position:sticky;bottom:8px;z-index:20;margin-top:12px;padding:8px 10px 9px;border:1px solid var(--music-line);border-radius:18px;background:color-mix(in srgb,var(--theme-surface) 94%,transparent);box-shadow:0 12px 30px -22px rgba(0,0,0,.55);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px)}.dock-main{display:flex;align-items:center;gap:10px;width:100%;border:0;background:none;color:var(--theme-text);text-align:left}.dock-art{width:43px;height:43px;flex:none;display:grid;place-items:center;border-radius:50%;overflow:hidden;background:var(--theme-soft);color:var(--theme-primary)}.dock-art img{width:100%;height:100%;object-fit:cover}.dock-art.spinning img{animation:music-spin 12s linear infinite}.dock-copy{min-width:0;display:flex;flex-direction:column;gap:2px}.dock-copy strong,.dock-copy small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dock-copy strong{font-size:11.5px}.dock-copy small{color:var(--theme-muted);font-size:9px}
.dock-progress,.full-progress{display:grid;grid-template-columns:31px minmax(0,1fr) 31px;align-items:center;gap:5px;color:var(--theme-muted);font-size:8px;font-variant-numeric:tabular-nums}.dock-progress input,.full-progress input,.volume-row input{width:100%;height:3px;appearance:none;border-radius:99px;background:linear-gradient(to right,var(--theme-primary) var(--p),var(--theme-border-soft) var(--p))}.dock-progress input::-webkit-slider-thumb,.full-progress input::-webkit-slider-thumb,.volume-row input::-webkit-slider-thumb{width:10px;height:10px;appearance:none;border-radius:50%;background:var(--theme-primary)}.dock-controls,.full-controls{display:flex;align-items:center;justify-content:center;gap:10px}.dock-controls button{border:0;background:none;color:var(--theme-text);font-size:14px}.dock-controls .dock-play{width:36px;height:36px;border-radius:50%;background:var(--theme-primary);color:var(--theme-inverse);font-size:11px}.player-full{position:fixed;inset:0;z-index:320;display:flex;flex-direction:column;padding:max(12px,env(safe-area-inset-top)) 18px max(16px,env(safe-area-inset-bottom));background:var(--theme-bg,var(--theme-surface));color:var(--theme-text)}.player-full-bar{display:flex;align-items:center;gap:5px;min-height:42px}.player-full-bar button{min-width:34px;height:34px;padding:0 6px;border:0;border-radius:0;background:none;box-shadow:none;color:var(--theme-muted);font-size:10px}.player-full-bar button.on{color:var(--theme-text-strong);font-weight:700}.player-full-bar button.liked{color:#d85862}.player-full-bar span{flex:1}.player-full-back{font-size:22px!important}.player-full-stage{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:10px 0}.full-cover-wrap{display:flex;flex-direction:column;align-items:center;width:100%}.full-cover{width:min(62vw,300px);aspect-ratio:1;display:grid;place-items:center;border-radius:50%;overflow:hidden;background:var(--theme-soft);color:var(--theme-primary);box-shadow:0 30px 70px -38px rgba(0,0,0,.6)}.full-cover img{width:100%;height:100%;object-fit:cover}.full-cover.spinning{animation:music-spin 18s linear infinite}.full-cover-wrap h2{margin:23px 0 5px;font-size:21px;font-weight:500;text-align:center}.full-cover-wrap p{margin:0;color:var(--theme-muted);font-size:11px}
.lyrics-wrap{width:100%;height:100%;max-height:53vh;overflow-y:auto;padding:20px 10px;scroll-behavior:smooth}.lyrics-lines{display:flex;flex-direction:column;gap:15px;padding:28vh 0}.lyrics-lines p{margin:0;color:var(--theme-muted);font-size:13px;line-height:1.65;text-align:center;opacity:.55;transition:.2s}.lyrics-lines p.active{color:var(--theme-text-strong);font-size:15px;opacity:1;transform:scale(1.02)}
.up-next{display:flex;flex-direction:column;gap:4px;padding:7px 0;border-top:1px solid var(--music-line)}.up-next>span{color:var(--theme-muted);font-size:9px;letter-spacing:.1em}.up-next button{display:grid;grid-template-columns:32px minmax(0,1fr) auto;align-items:center;gap:8px;padding:4px 0;border:0;background:none;color:var(--theme-text);text-align:left}.up-next img{width:32px;height:32px;border-radius:7px;object-fit:cover}.up-next button>template{width:32px;height:32px;border-radius:7px}.up-next span{overflow:hidden;font-size:10px;text-overflow:ellipsis;white-space:nowrap}.up-next small{color:var(--theme-muted);font-size:8.5px}.full-controls{padding:14px 0 3px}.full-controls button{border:0;background:none;color:var(--theme-text);font-size:17px}.full-controls .full-prev,.full-controls .full-next{font-size:30px}.full-controls .full-play{width:62px;height:62px;border-radius:50%;background:var(--theme-primary);color:var(--theme-inverse);font-size:18px}.volume-row{display:grid;grid-template-columns:34px minmax(0,1fr) 34px;align-items:center;gap:7px;padding-top:10px;color:var(--theme-muted);font-size:9px}.volume-row b{text-align:right;font-weight:500}
.music-modal-layer{position:fixed;inset:0;z-index:340;box-sizing:border-box;width:100%;height:100vh;height:100dvh;max-height:100dvh;display:grid;place-items:center;padding:max(8px,env(safe-area-inset-top)) 12px max(8px,env(safe-area-inset-bottom));overflow:hidden;background:rgba(0,0,0,.36);-webkit-backdrop-filter:blur(5px);backdrop-filter:blur(5px)}.music-modal{box-sizing:border-box;width:min(460px,100%);max-height:min(calc(100dvh - 24px),720px);overflow:auto;overscroll-behavior:contain;padding:14px;border:1px solid var(--music-line);border-radius:18px;background:var(--theme-surface);color:var(--theme-text);display:flex;flex-direction:column;gap:10px}.music-modal.small-modal{width:min(360px,100%)}.music-modal header{display:flex;align-items:center;justify-content:space-between;gap:10px}.music-modal header strong{font-size:13px}.music-modal header button{border:0;background:none;color:var(--theme-muted);font-size:18px}.music-modal textarea,.modal-input{box-sizing:border-box;width:100%;padding:9px 10px;border:1px solid var(--music-line);border-radius:10px;background:var(--theme-soft);color:var(--theme-text);font:inherit;font-size:10.5px;resize:vertical}.modal-note{margin:0;color:var(--theme-muted);font-size:9.5px;line-height:1.7}.add-file-row,.soft-action{min-height:38px;padding:0 12px;border:1px solid var(--music-line);border-radius:11px;background:var(--theme-soft);color:var(--theme-text);font-size:10px;font-weight:700;text-align:left}.soft-action.danger{color:var(--theme-accent-warm)}
.modal-actions{display:flex;justify-content:flex-end;gap:7px;margin-top:3px}.modal-actions button{min-height:36px;padding:0 13px;border:1px solid var(--music-line);border-radius:10px;background:var(--theme-soft);color:var(--theme-text);font-size:10px;font-weight:700}.modal-actions button.primary{border-color:var(--theme-primary);background:var(--theme-primary);color:var(--theme-inverse)}
.settings-modal{height:min(86dvh,760px);max-height:calc(100dvh - 24px);overflow:hidden}.settings-tabs{display:flex;overflow-x:auto;border-bottom:1px solid var(--music-line);scrollbar-width:none}.settings-tabs button{flex:none;height:38px;padding:0 11px;border:0;border-bottom:2px solid transparent;background:none;color:var(--theme-muted);font-size:9.5px}.settings-tabs button.on{border-bottom-color:var(--theme-primary);color:var(--theme-text-strong);font-weight:700}.setting-pane{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding-right:2px}.setting-line{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid var(--music-line);font-size:10px}.setting-line>span:first-child{flex:1;min-width:0;line-height:1.5}.setting-line select,.setting-line input[type=text],.setting-field input{box-sizing:border-box;min-width:0;padding:7px 8px;border:1px solid var(--music-line);border-radius:8px;background:var(--theme-soft);color:var(--theme-text);font:inherit;font-size:9.5px}.setting-line select{max-width:160px}.setting-line input[type=text]{max-width:190px}.range-line{display:flex;align-items:center;gap:7px;width:min(180px,56%)}.range-line input{flex:1;min-width:0}.range-line b{width:34px;text-align:right;font-size:9px}.setting-line input[type=checkbox]{accent-color:var(--theme-primary)}.setting-field{display:flex;flex-direction:column;gap:6px;padding:8px 0;font-size:10px}.setting-field span{color:var(--theme-muted)}.setting-field input{width:100%}
.queue-list,.clean-list{display:flex;flex-direction:column;gap:5px;max-height:44dvh;overflow:auto;overscroll-behavior:contain}.queue-list article,.clean-list article{display:flex;align-items:center;gap:8px;padding:6px;border:1px solid var(--music-line);border-radius:10px;background:var(--theme-soft)}.queue-main{flex:1;min-width:0;display:flex;align-items:center;gap:8px;border:0;background:none;color:var(--theme-text);text-align:left}.queue-main>.mini-cover,.clean-list .mini-cover{width:34px;height:34px;flex:none}.queue-main>span:last-child,.clean-list article>span:last-child{min-width:0;display:flex;flex-direction:column;gap:2px}.queue-main strong,.clean-list strong{overflow:hidden;font-size:10px;text-overflow:ellipsis;white-space:nowrap}.queue-main small,.clean-list small{color:var(--theme-muted);font-size:8px}.queue-list article>button:last-child{width:25px;height:25px;border:0;background:none;color:var(--theme-muted)}
.sleep-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.sleep-options button{min-height:38px;border:1px solid var(--music-line);border-radius:10px;background:var(--theme-soft);color:var(--theme-text);font-size:10px}
.playlist-owner-chips{padding-bottom:2px}.together-current{display:flex;align-items:center;gap:8px;padding:10px 11px;border:1px solid var(--music-line);border-radius:12px;background:var(--theme-soft);font-size:9.5px}.together-current span{color:var(--theme-muted)}.together-current strong{flex:1;font-size:11px}.together-current button{min-height:30px;padding:0 10px;border:1px solid var(--music-line);border-radius:9px;background:var(--theme-surface);color:var(--theme-text);font-size:9px}
.pending-invites article{align-items:flex-start;flex-wrap:wrap}.invite-answer{display:flex;gap:4px;margin-left:auto}.invite-answer button{min-height:29px;padding:0 8px;border:1px solid var(--music-line);border-radius:8px;background:var(--theme-soft);color:var(--theme-text);font-size:8.5px}.invite-answer button.primary{border-color:var(--theme-primary);background:var(--theme-primary);color:var(--theme-inverse)}
.section-head small{color:var(--theme-muted);font-size:9px}.quote-modal{max-height:min(calc(100dvh - 24px),720px)}.quote-list{display:flex;flex-direction:column;gap:7px;max-height:58dvh;overflow:auto;overscroll-behavior:contain}.quote-list article{padding:10px;border:1px solid var(--music-line);border-radius:12px;background:var(--theme-soft);display:flex;flex-direction:column;gap:7px}.quote-meta{display:flex;align-items:center;justify-content:space-between;gap:8px;color:var(--theme-muted);font-size:8.5px}.quote-meta span{color:var(--theme-primary)}.quote-list p{margin:0;white-space:pre-wrap;font-size:11px;line-height:1.75;color:var(--theme-text)}.quote-list small{color:var(--theme-muted);font-size:8.5px}.quote-list article>button{align-self:flex-start;min-height:27px;padding:0 8px;border:1px solid var(--music-line);border-radius:8px;background:var(--theme-surface);color:var(--theme-text);font-size:8.5px}@keyframes music-spin{to{transform:rotate(360deg)}}.music-pop-enter-active,.music-pop-leave-active{transition:opacity .18s ease,transform .18s ease}.music-pop-enter-from,.music-pop-leave-to{opacity:0;transform:translateY(6px)}
@media(max-width:560px){.music-app{padding:0 9px 100px}.music-greet h1{font-size:25px}.daily-art{width:72px;height:72px}.daily-copy strong{font-size:19px}.daily-strip{grid-auto-columns:88px}.track-art{width:38px;height:38px}.player-full{padding-left:12px;padding-right:12px}.player-full-bar button{padding:0 4px}.full-cover{width:min(68vw,260px)}.lyrics-wrap{padding-left:2px;padding-right:2px}.music-modal-layer{padding:max(8px,env(safe-area-inset-top)) 8px max(8px,env(safe-area-inset-bottom))}.music-modal{max-height:calc(100dvh - 16px)}.settings-modal{height:min(88dvh,760px);max-height:calc(100dvh - 16px)}.setting-line{align-items:flex-start;flex-direction:column}.setting-line select,.setting-line input[type=text],.range-line{width:100%;max-width:none}.modal-actions button{flex:1;min-height:38px}}
</style>