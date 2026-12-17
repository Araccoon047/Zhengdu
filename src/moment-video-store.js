const DB_NAME = 'zhengdu_moment_videos_v1'
const DB_VERSION = 1
const STORE_NAME = 'videos'
const IDB_PREFIX = 'idb:'
let dbPromise = null

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('当前浏览器不支持朋友圈视频存储'))
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('朋友圈视频存储打开失败'))
  })
  return dbPromise
}

function makeVideoId() {
  return 'mv' + Date.now() + Math.random().toString(36).slice(2, 8)
}

export function isMomentVideoRef(value) {
  return typeof value === 'string' && value.startsWith(IDB_PREFIX)
}

export function momentVideoId(ref) {
  return isMomentVideoRef(ref) ? ref.slice(IDB_PREFIX.length) : ''
}

export async function saveMomentVideoFile(file) {
  if (!file || !String(file.type || '').startsWith('video/')) return ''
  const db = await openDb()
  const id = makeVideoId()
  const blob = file.slice(0, file.size, file.type || 'video/mp4')
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).put({ id, blob, type: blob.type, name: file.name || '', createdAt: Date.now() })
    tx.oncomplete = () => resolve(true)
    tx.onerror = () => reject(tx.error || new Error('朋友圈视频保存失败'))
  })
  return IDB_PREFIX + id
}

export async function loadMomentVideoBlob(ref) {
  const id = momentVideoId(ref)
  if (!id) return null
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const request = tx.objectStore(STORE_NAME).get(id)
    request.onsuccess = () => resolve(request.result?.blob || null)
    request.onerror = () => reject(request.error || new Error('朋友圈视频读取失败'))
  })
}

export async function deleteMomentVideo(ref) {
  const id = momentVideoId(ref)
  if (!id) return false
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).delete(id)
    tx.oncomplete = () => resolve(true)
    tx.onerror = () => reject(tx.error || new Error('朋友圈视频删除失败'))
  })
}

function waitForEvent(target, eventName, timeoutMs = 2400) {
  return new Promise((resolve) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      target.removeEventListener(eventName, finish)
      target.removeEventListener('error', finish)
      resolve(true)
    }
    target.addEventListener(eventName, finish, { once: true })
    target.addEventListener('error', finish, { once: true })
    window.setTimeout(finish, timeoutMs)
  })
}

export async function inspectMomentVideo(file) {
  if (!file || !String(file.type || '').startsWith('video/')) {
    throw new Error('请选择视频文件')
  }
  const objectUrl = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.src = objectUrl
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  await waitForEvent(video, 'loadeddata')
  const duration = Number.isFinite(video.duration) ? video.duration : 0
  let poster = ''
  try {
    const target = duration > 0 ? Math.min(Math.max(0.05, duration * 0.08), Math.max(0.05, duration - 0.05)) : 0.05
    video.currentTime = target
    await waitForEvent(video, 'seeked', 1200)
    const width = Math.min(640, video.videoWidth || 320)
    const height = Math.max(1, Math.round(width * ((video.videoHeight || 180) / (video.videoWidth || 320))))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(video, 0, 0, width, height)
    poster = canvas.toDataURL('image/jpeg', 0.72)
  } catch {
    poster = ''
  }
  return { objectUrl, duration, poster }
}