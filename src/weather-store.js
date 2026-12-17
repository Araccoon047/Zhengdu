import { reactive } from 'vue'

// 心知天气免费版前端直连：使用“公钥 + 私钥签名”认证。
// 公钥为用户提供；私钥需要在控制台产品详情里获取后填到这里（没有后端时无法真正隐藏私钥）。
const SENIVERSE_PUBLIC_KEY = 'P8feX6BgSa3mCKGSI'
const SENIVERSE_PRIVATE_KEY = 'SiugskRjqdyJGIelg'
const SENIVERSE_NOW_URL = 'https://api.seniverse.com/v3/weather/now.json'
const WEATHER_CACHE_KEY = 'zhengdu_weather_seniverse_v1'
const WEATHER_CITY_KEY = 'zhengdu_weather_city_v1'
const WEATHER_TTL = 15 * 60 * 1000


function readWeatherCity() {
  try {
    return String(localStorage.getItem(WEATHER_CITY_KEY) || '').trim().slice(0, 30)
  } catch {
    return ''
  }
}

export const weatherSettings = reactive({
  city: readWeatherCity(),
})

export const weatherState = reactive({
  loading: false,
  ready: false,
  error: '',
  place: '',
  condition: '',
  temp: null,
  code: '',
  queryLocation: '',
  updatedAt: 0,
})

let pending = null
let refreshSerial = 0

function roundTemp(value) {
  const number = Number(value)
  return Number.isFinite(number) ? Math.round(number) : null
}

function readCache() {
  try {
    const saved = JSON.parse(localStorage.getItem(WEATHER_CACHE_KEY) || 'null')
    if (!saved || typeof saved !== 'object') return null
    if (!String(saved.condition || '').trim() || !Number.isFinite(Number(saved.temp))) return null
    return saved
  } catch {
    return null
  }
}

function writeCache(data) {
  try { localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(data)) } catch {}
}

function applyState(data) {
  Object.assign(weatherState, {
    loading: false,
    ready: true,
    error: '',
    ...data,
  })
}

function fetchWithTimeout(url, timeout = 10000) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeout) : null
  return fetch(url, {
    method: 'GET',
    cache: 'no-store',
    signal: controller?.signal,
  }).finally(() => {
    if (timer) clearTimeout(timer)
  })
}

function toCoordinateQuery(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return ''
  return `${lat.toFixed(4)}:${lon.toFixed(4)}`
}

function geolocationCoordinates() {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve('')
      return
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve(toCoordinateQuery(
        Number(position.coords.latitude),
        Number(position.coords.longitude)
      )),
      () => resolve(''),
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 20 * 60 * 1000 }
    )
  })
}

async function resolveLocationQuery() {
  // 手动校准城市优先；留空时才走设备/浏览器定位，最后退回心知的 IP 定位。
  const manualCity = String(weatherSettings.city || '').trim()
  if (manualCity) return manualCity
  try {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return 'ip'
    if (navigator.permissions?.query) {
      try {
        const permission = await navigator.permissions.query({ name: 'geolocation' })
        if (permission.state === 'denied') return 'ip'
      } catch {}
    }
    const coords = await geolocationCoordinates()
    if (coords) return coords
  } catch {}
  return 'ip'
}

function bytesToBase64(bytes) {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i])
  return btoa(binary)
}

async function buildSignature() {
  if (!SENIVERSE_PRIVATE_KEY) throw new Error('缺少心知天气私钥')
  if (!SENIVERSE_PUBLIC_KEY) throw new Error('缺少心知天气公钥')
  if (typeof crypto === 'undefined' || !crypto.subtle) throw new Error('当前浏览器不支持签名认证')
  const ts = String(Math.floor(Date.now() / 1000))
  const ttl = '300'
  const uid = SENIVERSE_PUBLIC_KEY
  const signed = `ts=${ts}&ttl=${ttl}&uid=${uid}`
  const encoder = new TextEncoder()
  const hmacKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(SENIVERSE_PRIVATE_KEY),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  )
  const signature = await crypto.subtle.sign('HMAC', hmacKey, encoder.encode(signed))
  return { ts, ttl, uid, sig: bytesToBase64(new Uint8Array(signature)) }
}

async function fetchSeniverseWeather(locationQuery = 'ip') {
  const auth = await buildSignature()
  const params = new URLSearchParams({
    ts: auth.ts,
    ttl: auth.ttl,
    uid: auth.uid,
    sig: auth.sig,
    location: locationQuery || 'ip',
    language: 'zh-Hans',
    unit: 'c',
  })
  const response = await fetchWithTimeout(`${SENIVERSE_NOW_URL}?${params.toString()}`)
  if (!response.ok) {
    throw new Error(response.status === 400 || response.status === 404 ? '没有找到这个城市，请检查城市名' : '心知天气接口没有返回数据')
  }
  const data = await response.json()
  const result = Array.isArray(data?.results) ? data.results[0] : null
  const now = result?.now || {}
  const location = result?.location || {}
  const condition = String(now.text || '').trim()
  const temp = roundTemp(now.temperature)
  if (!condition || temp === null) throw new Error('心知天气返回内容不完整')
  return {
    condition,
    temp,
    code: now.code === undefined || now.code === null ? '' : String(now.code),
    place: String(location.name || '').trim(),
    queryLocation: locationQuery || 'ip',
    updatedAt: Date.now(),
  }
}

export async function refreshWeather(force = false) {
  if (pending && !force) return pending
  const serial = ++refreshSerial
  const cached = readCache()
  const cacheFresh = Boolean(cached && Date.now() - Number(cached.updatedAt || 0) < WEATHER_TTL)
  const task = (async () => {
    weatherState.loading = true
    weatherState.error = ''
    try {
      const query = await resolveLocationQuery()
      if (serial !== refreshSerial) return weatherState
      if (!force && cacheFresh && query === String(cached.queryLocation || '')) {
        applyState(cached)
        return weatherState
      }
      const weather = await fetchSeniverseWeather(query)
      if (serial !== refreshSerial) return weatherState
      applyState(weather)
      writeCache(weather)
    } catch (error) {
      if (serial !== refreshSerial) return weatherState
      if (cached) {
        applyState({ ...cached, error: '天气更新失败，正在显示上次结果' })
      } else {
        weatherState.loading = false
        weatherState.ready = true
        weatherState.error = error?.message === '缺少心知天气私钥'
          ? '需要补充心知天气私钥'
          : error?.message === '没有找到这个城市，请检查城市名'
            ? error.message
            : '天气获取失败，请检查网络'
      }
    } finally {
      if (pending === task) pending = null
    }
    return weatherState
  })()
  pending = task
  return task
}

export async function setWeatherCity(value) {
  const city = String(value || '').trim().slice(0, 30)
  weatherSettings.city = city
  try {
    if (city) localStorage.setItem(WEATHER_CITY_KEY, city)
    else localStorage.removeItem(WEATHER_CITY_KEY)
  } catch {}
  try { localStorage.removeItem(WEATHER_CACHE_KEY) } catch {}
  Object.assign(weatherState, {
    loading: true,
    ready: false,
    error: '',
    place: '',
    condition: '',
    temp: null,
    code: '',
    queryLocation: '',
    updatedAt: 0,
  })
  return refreshWeather(true)
}
