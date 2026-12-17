function normalizeHex(value, fallback = '#ffffff') {
  const raw = String(value || '').trim()
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toLowerCase()
  if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
    return ('#' + raw.slice(1).split('').map((ch) => ch + ch).join('')).toLowerCase()
  }
  return fallback
}

function parseHex(hex) {
  const value = normalizeHex(hex)
  return [
    Number.parseInt(value.slice(1, 3), 16),
    Number.parseInt(value.slice(3, 5), 16),
    Number.parseInt(value.slice(5, 7), 16),
  ]
}

function toHex(rgb) {
  return '#' + rgb.map((channel) => Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, '0')).join('')
}

function mixHex(a, b, weight = 0.5) {
  const first = parseHex(a)
  const second = parseHex(b)
  const ratio = Math.max(0, Math.min(1, Number(weight) || 0))
  return toHex(first.map((channel, index) => channel + (second[index] - channel) * ratio))
}

function rgbText(hex) {
  return parseHex(hex).join(', ')
}

function luminance(hex) {
  const channels = parseHex(hex).map((value) => {
    const normalized = value / 255
    return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4
  })
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
}

function buildPalette({
  bg,
  surface,
  soft,
  pale,
  text,
  textStrong,
  muted,
  border,
  borderSoft,
  primary,
  primaryLight,
  accent,
  inverse,
  bgDeep,
  bgTint,
}) {
  const overlay = luminance(bg) < 0.4 ? '0, 0, 0' : '0, 0, 0'
  return {
    '--theme-bg': bg,
    '--theme-bg-deep': bgDeep || mixHex(bg, '#000000', 0.08),
    '--theme-bg-tint': bgTint || soft,
    '--theme-surface': surface,
    '--theme-surface-rgb': rgbText(surface),
    '--theme-soft': soft,
    '--theme-soft-rgb': rgbText(soft),
    '--theme-pale': pale || soft,
    '--theme-pale-rgb': rgbText(pale || soft),
    '--theme-text': text,
    '--theme-text-strong': textStrong || text,
    '--theme-text-rgb': rgbText(text),
    '--theme-muted': muted,
    '--theme-muted-rgb': rgbText(muted),
    '--theme-border': border,
    '--theme-border-rgb': rgbText(border),
    '--theme-border-soft': borderSoft,
    '--theme-primary': primary,
    '--theme-primary-rgb': rgbText(primary),
    '--theme-primary-light': primaryLight || primary,
    '--theme-accent': accent || primary,
    '--theme-accent-rgb': rgbText(accent || primary),
    '--theme-overlay-rgb': overlay,
    '--theme-inverse': inverse,
    '--theme-shadow-rgb': overlay,
  }
}

export const MOMENTS_THEME_OPTIONS = [
  { id: 'white', label: '白色' },
  { id: 'black', label: '黑色' },
  { id: 'custom', label: '自定义' },
]

export function momentsThemePalette(settings = {}) {
  const mode = ['white', 'black', 'custom'].includes(settings.momentsTheme) ? settings.momentsTheme : 'white'
  if (mode === 'black') {
    return buildPalette({
      bg: '#09090b',
      surface: '#121214',
      soft: '#1c1c20',
      pale: '#25252a',
      text: '#f4f4f5',
      textStrong: '#ffffff',
      muted: '#a3a3ad',
      border: '#32323a',
      borderSoft: '#24242a',
      primary: '#f4f4f5',
      primaryLight: '#d4d4d8',
      accent: '#f4f4f5',
      inverse: '#111114',
      bgDeep: '#050506',
      bgTint: '#18181c',
    })
  }
  if (mode === 'custom') {
    const base = normalizeHex(settings.momentsThemeColor, '#ffffff')
    if (luminance(base) > 0.58) {
      const primary = mixHex(base, '#000000', 0.46)
      return buildPalette({
        bg: base,
        surface: mixHex(base, '#ffffff', 0.38),
        soft: mixHex(base, '#ffffff', 0.24),
        pale: mixHex(base, '#ffffff', 0.12),
        text: '#202024',
        textStrong: '#111114',
        muted: mixHex('#202024', base, 0.48),
        border: mixHex(base, '#111114', 0.18),
        borderSoft: mixHex(base, '#111114', 0.09),
        primary,
        primaryLight: mixHex(base, '#000000', 0.3),
        accent: primary,
        inverse: '#ffffff',
        bgDeep: mixHex(base, '#000000', 0.07),
        bgTint: mixHex(base, '#ffffff', 0.45),
      })
    }
    return buildPalette({
      bg: base,
      surface: mixHex(base, '#ffffff', 0.07),
      soft: mixHex(base, '#ffffff', 0.1),
      pale: mixHex(base, '#ffffff', 0.15),
      text: '#f5f5f6',
      textStrong: '#ffffff',
      muted: mixHex('#ffffff', base, 0.56),
      border: mixHex(base, '#ffffff', 0.22),
      borderSoft: mixHex(base, '#ffffff', 0.12),
      primary: '#ffffff',
      primaryLight: mixHex('#ffffff', base, 0.14),
      accent: '#ffffff',
      inverse: '#111114',
      bgDeep: mixHex(base, '#000000', 0.2),
      bgTint: mixHex(base, '#ffffff', 0.04),
    })
  }
  return buildPalette({
    bg: '#ffffff',
    surface: '#ffffff',
    soft: '#f5f5f5',
    pale: '#ededed',
    text: '#333333',
    textStrong: '#202020',
    muted: '#858585',
    border: '#d4d4d4',
    borderSoft: '#e7e7e7',
    primary: '#171717',
    primaryLight: '#404040',
    accent: '#4d4d4d',
    inverse: '#ffffff',
    bgDeep: '#e8e8e8',
    bgTint: '#f7f7f7',
  })
}