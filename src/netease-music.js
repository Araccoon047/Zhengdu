const DEFAULT_METING = 'https://api.injahow.cn/meting/'
const DEFAULT_PLAYLIST = 'https://api.qijieya.cn/meting/'
let metingUrl = DEFAULT_METING
let playlistUrl = DEFAULT_PLAYLIST

function enc(value) { return encodeURIComponent(String(value)) }

export function parseSongId(input) {
  const value = String(input || '').trim()
  if (!value) return ''
  if (/^\d+$/.test(value)) return value
  let match = value.match(/[?&]id=(\d+)/)
  if (match) return match[1]
  match = value.match(/\/(?:song|playlist)\/(\d+)/i)
  if (match) return match[1]
  match = value.match(/\/(\d{5,})(?:\.mp3)?(?:\?|#|$)/)
  return match ? match[1] : ''
}

export function parsePlaylistId(input) {
  const value = String(input || '').trim()
  if (!value || /\.mp3/i.test(value)) return ''
  const match = value.match(/playlist[\/?#&!\s]*(?:id=)?(\d+)/i)
  return match ? match[1] : ''
}

export function isShortLink(input) {
  return /(?:^|[\s/])163cn\.tv\/[\w-]+/i.test(String(input || '').trim())
}

export function toPlayUrl(id) {
  return `${metingUrl}?server=netease&type=url&id=${enc(id)}`
}

export function toPicUrl(picId) {
  return `${metingUrl}?server=netease&type=pic&id=${enc(picId)}`
}

export async function fetchSongInfo(id) {
  const response = await fetch(`${metingUrl}?server=netease&type=song&id=${enc(id)}`)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const list = await response.json()
  const song = Array.isArray(list) ? list[0] : null
  if (!song?.name) return null
  return {
    id: String(id),
    name: song.name,
    artist: song.artist || '',
    cover: song.pic || '',
    lyric: song.lrc || '',
    playUrl: toPlayUrl(id),
  }
}

export async function resolveShortLink(link) {
  const target = String(link || '').trim().replace(/^http:\/\//i, 'https://')
  const proxies = [
    `https://api.allorigins.win/raw?url=${enc(target)}`,
    `https://proxy.cors.sh/${target}`,
  ]
  const results = await Promise.all(proxies.map(async (url) => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
    const timer = setTimeout(() => controller?.abort(), 7000)
    try {
      const response = await fetch(url, controller ? { signal: controller.signal } : undefined)
      if (!response.ok) return ''
      const text = await response.text()
      const match = text.match(/music\.163\.com[^"'<>]*?\/song[^"'<>]*?(?:id=)?(\d{5,})/i) ||
        text.match(/(?:song[\/?#]+id=|song\/)[^"'<>]{0,40}?(\d{5,})/i)
      return match ? match[1] : ''
    } catch {
      return ''
    } finally {
      clearTimeout(timer)
    }
  }))
  return results.find(Boolean) || ''
}

function parseMetingList(text) {
  let data
  try { data = JSON.parse(text) } catch { return [] }
  if (!Array.isArray(data)) return []
  return data.map((track) => {
    if (!track) return null
    const match = String(track.url || '').match(/[?&]id=(\d+)/)
    const id = match ? match[1] : ''
    if (!id) return null
    return {
      id,
      name: track.name || track.title || '',
      artist: track.artist || track.author || '',
      cover: track.pic || '',
      playUrl: toPlayUrl(id),
    }
  }).filter(Boolean)
}

export async function fetchPlaylist(playlistId) {
  const id = enc(playlistId)
  const sources = [
    `${playlistUrl}?server=netease&type=playlist&id=${id}`,
    `${metingUrl}?server=netease&type=playlist&id=${id}`,
  ]
  const results = await Promise.all(sources.map(async (url) => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
    const timer = setTimeout(() => controller?.abort(), 9000)
    try {
      const response = await fetch(url, controller ? { signal: controller.signal } : undefined)
      if (!response.ok) return []
      return parseMetingList(await response.text())
    } catch {
      return []
    } finally {
      clearTimeout(timer)
    }
  }))
  return results[0].length >= results[1].length ? results[0] : results[1]
}

export function resolveInput(raw) {
  const lines = String(raw || '').split(/\r?\n+/).map((line) => line.trim()).filter(Boolean)
  const playlistIds = []
  const tracks = []
  for (const line of lines) {
    if (isShortLink(line)) { tracks.push({ short: line }); continue }
    const playlistId = parsePlaylistId(line)
    if (playlistId) {
      if (!playlistIds.includes(playlistId)) playlistIds.push(playlistId)
      continue
    }
    const songId = parseSongId(line)
    if (songId) {
      if (!tracks.includes(songId)) tracks.push(songId)
      continue
    }
    if (/^https?:\/\//i.test(line)) tracks.push({ direct: line })
  }
  return { playlistIds, tracks }
}

export function setNeteaseSources(options = {}) {
  if (options.meting) metingUrl = options.meting
  if (options.playlist) playlistUrl = options.playlist
}
const SEARCH_ENDPOINTS = [
  {
    id: 'vkeys',
    url: (query) => `https://api.vkeys.cn/v2/music/netease?word=${enc(query)}&num=50`,
  },
  {
    id: 'meto',
    url: (query) => `https://api.i-meto.com/meting/api?server=netease&type=search&id=${enc(query)}`,
  },
  {
    id: 'qijieya',
    url: (query) => `https://api.qijieya.cn/meting/?server=netease&type=search&id=${enc(query)}`,
  },
]

function normalizeSearchTrack(track) {
  if (!track || typeof track !== 'object') return null
  const rawUrl = String(track.url || track.playUrl || '').trim()
  let id = String(
    track.songid || track.songId || track.nid || track.id || track.song_id || ''
  ).trim()
  if (!id && rawUrl) {
    const match = rawUrl.match(/[?&]id=(\d{4,})/)
    if (match) id = match[1]
  }
  if (!/^\d{4,}$/.test(id)) {
    const match = String(track.link || '').match(/(?:song[\/?#]+id=|song\/)(\d{5,})/i)
    if (match) id = match[1]
  }
  if (!/^\d{4,}$/.test(id)) return null
  const name = String(track.name || track.title || track.songname || '').trim()
  if (!name) return null
  const artistValue = track.artist || track.author || track.singer || track.artists || ''
  const artist = Array.isArray(artistValue)
    ? artistValue.map((item) => item?.name || item).filter(Boolean).join(' / ')
    : String(artistValue?.name || artistValue || '').trim()
  const cover = String(
    track.pic || track.cover || track.albumPic || track.al?.picUrl || track.album?.picUrl || ''
  ).trim()
  const durationRaw = Number(track.duration || track.dur || track.interval || track.dt || 0)
  const duration = durationRaw > 10000 ? Math.round(durationRaw / 1000) : Math.round(durationRaw)
  return {
    id,
    name,
    artist,
    cover,
    duration: Number.isFinite(duration) ? Math.max(0, duration) : 0,
    playUrl: toPlayUrl(id),
    source: 'netease',
  }
}

async function fetchJsonWithTimeout(url, timeout = 7500) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = setTimeout(() => controller?.abort(), timeout)
  try {
    const response = await fetch(url, controller ? { signal: controller.signal, cache: 'no-store' } : { cache: 'no-store' })
    if (!response.ok) return null
    const text = await response.text()
    if (!text) return null
    try { return JSON.parse(text) } catch { return text }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

function rowsFromSearchPayload(payload) {
  if (Array.isArray(payload)) return payload
  if (!payload || typeof payload !== 'object') return []
  for (const key of ['data', 'result', 'songs', 'list', 'items']) {
    if (Array.isArray(payload[key])) return payload[key]
    if (payload[key] && typeof payload[key] === 'object') {
      const nested = rowsFromSearchPayload(payload[key])
      if (nested.length) return nested
    }
  }
  return []
}

export async function searchNetease(query, options = {}) {
  const keyword = String(query || '').trim()
  if (!keyword) return []
  const endpoints = Array.isArray(options.endpoints) && options.endpoints.length
    ? SEARCH_ENDPOINTS.filter((item) => options.endpoints.includes(item.id))
    : SEARCH_ENDPOINTS
  const responses = await Promise.all(endpoints.map(async (endpoint) => {
    const payload = await fetchJsonWithTimeout(endpoint.url(keyword), options.timeout || 7500)
    return rowsFromSearchPayload(payload)
  }))
  const seen = new Set()
  const rows = []
  for (const list of responses) {
    for (const raw of list) {
      const row = normalizeSearchTrack(raw)
      if (!row || seen.has(row.id)) continue
      seen.add(row.id)
      rows.push(row)
      if (rows.length >= 60) break
    }
    if (rows.length >= 60) break
  }
  const rank = (row) => {
    const name = row.name.toLowerCase()
    const key = keyword.toLowerCase()
    if (name === key) return 0
    if (name.startsWith(key)) return 1
    return 2
  }
  return rows.sort((a, b) => rank(a) - rank(b))
}

function normalizeAccountSong(song) {
  if (!song || !song.id) return null
  const artists = Array.isArray(song.ar) ? song.ar : Array.isArray(song.artists) ? song.artists : []
  const album = song.al || song.album || {}
  return normalizeSearchTrack({
    id: song.id,
    name: song.name,
    artist: artists,
    cover: album.picUrl || album.blurPicUrl || '',
    duration: Number(song.dt || song.duration || 0) > 10000
      ? Math.round(Number(song.dt || song.duration || 0) / 1000)
      : Number(song.dt || song.duration || 0),
  })
}

export async function fetchNeteaseDaily(settings = {}) {
  const api = String(settings.api || '').trim().replace(/\/+$/, '')
  if (!api) return { rows: [], reason: '未配置网易云接口，改用本机每日推荐' }
  const cookie = String(settings.cookie || '').trim().replace(/^MUSIC_U=/i, '')
  const separator = '/recommend/songs'.includes('?') ? '&' : '?'
  const url = `${api}/recommend/songs${separator}timestamp=${Date.now()}${cookie ? `&cookie=${enc(`MUSIC_U=${cookie}`)}` : ''}`
  const payload = await fetchJsonWithTimeout(url, 14000)
  const songs = payload?.data?.dailySongs || payload?.recommend?.dailySongs || []
  const rows = songs.map(normalizeAccountSong).filter(Boolean).slice(0, 30)
  return {
    rows,
    reason: rows.length ? '' : cookie ? '接口没有返回每日推荐，可能 Cookie 已过期' : '接口没有返回每日推荐，请确认接口可用并已登录',
  }
}

export async function fetchSongLyric(id) {
  if (!id) return ''
  const lrcEndpoints = [
    `${metingUrl}?server=netease&type=lrc&id=${enc(id)}`,
    `https://api.moeyao.cn/meting/?server=netease&type=lrc&id=${enc(id)}`,
  ]
  const responses = await Promise.all(lrcEndpoints.map((url) => fetchJsonWithTimeout(url, 10000)))
  for (const payload of responses) {
    if (typeof payload === 'string' && /\[\d{1,2}:\d{2}/.test(payload)) return payload
    if (Array.isArray(payload) && payload[0]?.lrc) return String(payload[0].lrc)
    if (payload && typeof payload === 'object') {
      const lyric = payload.lrc || payload.lyric || payload.data?.lrc || payload.data?.lyric
      if (lyric) return String(lyric)
    }
  }
  return ''
}