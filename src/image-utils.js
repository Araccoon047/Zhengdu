export function imageFileToOriginalDataUrl(file) {
  if (!file || !file.type?.startsWith('image/')) return Promise.resolve('')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('图片读取失败'))
    reader.onload = () => resolve(String(reader.result || ''))
    reader.readAsDataURL(file)
  })
}
const IMAGE_PROXY_PREFIX = 'https://wsrv.nl/?url='

export function imageProxyUrl(url) {
  return `${IMAGE_PROXY_PREFIX}${encodeURIComponent(String(url || '').trim())}&n=-1`
}

export function normalizeImageUrl(value, options = {}) {
  let url = String(value || '').trim()
  if (!url) return ''
  const markdown = url.match(/!\[[^\]]*]\(\s*([^)\s]+)\s*\)/)
  if (markdown) url = markdown[1]
  url = url
    .replace(/^<|>$/g, '')
    .replace(/&amp;/gi, '&')
    .replace(/&#38;/g, '&')
    .trim()
  if (!url) return ''
  if (/^(data:image\/|blob:)/i.test(url)) return url
  if (url.startsWith('//')) url = `https:${url}`
  if (/^github\.com\//i.test(url)) url = `https://${url}`
  const githubBlob = url.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/i)
  if (githubBlob) {
    url = `https://raw.githubusercontent.com/${githubBlob[1]}/${githubBlob[2]}/${githubBlob[3]}/${githubBlob[4]}`
  }
  const driveFile = url.match(/^https?:\/\/drive\.google\.com\/(?:file\/d\/|open\?id=)([^/?#]+)/i)
  if (driveFile) url = `https://drive.google.com/uc?export=view&id=${driveFile[1]}`
  if (!/^https?:\/\//i.test(url)) return ''
  if (options.proxyHttp !== false) {
    const pageIsHttps = typeof window !== 'undefined' && window.location?.protocol === 'https:'
    if (pageIsHttps && /^http:\/\//i.test(url)) return imageProxyUrl(url)
  }
  return url
}
export async function imageFileToDataUrl(file, maxSide, quality = 0.82) {
  if (!file || !file.type.startsWith('image/')) return ''
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('图片读取失败'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('图片解析失败'))
      img.onload = () => {
        try {
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
          const width = Math.max(1, Math.round(img.width * scale))
          const height = Math.max(1, Math.round(img.height * scale))
          const canvas = document.createElement('canvas')
          canvas.width = width
          canvas.height = height
          const ctx = canvas.getContext('2d')
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, width, height)
          ctx.drawImage(img, 0, 0, width, height)
          resolve(canvas.toDataURL('image/jpeg', quality))
        } catch (e) {
          reject(e)
        }
      }
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  })
}

const MOMENT_GIF_MAX_BYTES = 5 * 1024 * 1024
const MOMENT_IMAGE_MAX_BYTES = 30 * 1024 * 1024

function canvasSupportsWebp() {
  try {
    return document.createElement('canvas').toDataURL('image/webp').indexOf('image/webp') === 5
  } catch {
    return false
  }
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('图片解析失败'))
    image.src = src
  })
}

export async function imageFileToMomentDataUrl(file, options = {}) {
  if (!file || !String(file.type || '').startsWith('image/')) {
    throw new Error('请选择图片文件')
  }
  if (file.type === 'image/gif') {
    if (file.size > MOMENT_GIF_MAX_BYTES) throw new Error('GIF 图片请选择 5MB 以内的文件')
    return imageFileToOriginalDataUrl(file)
  }
  if (file.size > MOMENT_IMAGE_MAX_BYTES) {
    throw new Error('图片过大，请选择 30MB 以内的文件')
  }
  const maxEdge = Math.max(120, Number(options.maxEdge) || 800)
  const quality = Math.max(0.3, Math.min(0.95, Number(options.quality) || 0.86))
  const original = await imageFileToOriginalDataUrl(file)
  let source = null
  let width = 0
  let height = 0
  let bitmap = null
  try {
    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      } catch {
        bitmap = await createImageBitmap(file)
      }
      source = bitmap
      width = bitmap.width
      height = bitmap.height
    }
  } catch {
    source = null
  }
  if (!source) {
    const image = await loadImageElement(original)
    source = image
    width = image.naturalWidth || image.width
    height = image.naturalHeight || image.height
  }
  if (!width || !height) {
    if (bitmap?.close) bitmap.close()
    return original
  }
  const scale = Math.min(1, maxEdge / Math.max(width, height))
  if (scale >= 1 && original.length <= 1200000) {
    if (bitmap?.close) bitmap.close()
    return original
  }
  const targetWidth = Math.max(1, Math.round(width * scale))
  const targetHeight = Math.max(1, Math.round(height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = targetWidth
  canvas.height = targetHeight
  const context = canvas.getContext('2d')
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, targetWidth, targetHeight)
  if (bitmap?.close) bitmap.close()
  let output = ''
  try {
    if (file.type === 'image/png') output = canvas.toDataURL('image/png')
    else if (canvasSupportsWebp()) output = canvas.toDataURL('image/webp', quality)
    else output = canvas.toDataURL('image/jpeg', quality)
  } catch {
    output = ''
  }
  return output && output.length < original.length ? output : original
}
