export const TOAST_SKIN_OPTIONS = [
  { id: 'default', name: '默认', description: '争渡当前消息弹窗', dot: '#4a90e2', surface: 'rgba(255,255,255,.96)', text: '#4a90e2' },
  { id: 'cream', name: '奶油信笺', description: '米白纸张感，最贴近现有配色', dot: '#d8b98d', surface: '#fffdf8', text: '#2a2621' },
  { id: 'glass', name: '玻璃气泡', description: '半透明毛玻璃，适合照片背景', dot: '#b9c9bf', surface: 'rgba(255,255,255,.58)', text: '#232120' },
  { id: 'ink', name: '墨夜', description: '深色弹窗，夜间更醒目', dot: '#2b2b33', surface: '#17161a', text: '#f7f4ee' },
  { id: 'tape', name: '和纸胶带', description: '便签纸条与顶部胶带', dot: '#d7bd9a', surface: '#fbf6ea', text: '#4a3f30' },
  { id: 'line', name: '极简描边', description: '黑白线框与左侧竖线', dot: '#1c1916', surface: '#ffffff', text: '#1c1916' },
  { id: 'mono', name: '灰调讯息', description: '灰白排版与时间显示', dot: '#8c8984', surface: '#ffffff', text: '#17161a' },
  { id: 'quiet', name: '静默便条', description: '白纸与角落涂鸦', dot: '#cabfae', surface: '#ffffff', text: '#2c2925' },
  { id: 'frost', name: '雪雾胶囊', description: '雪雾半透明小胶囊', dot: '#cfdbe4', surface: 'rgba(255,255,255,.72)', text: '#3d3a37' },
  { id: 'blush', name: '樱雾', description: '轻柔粉白渐变', dot: '#f0cfd6', surface: '#fdf0f2', text: '#4a4444' },
  { id: 'veil', name: '治愈白', description: '白胶囊与竖分隔线', dot: '#e4dfd8', surface: '#ffffff', text: '#43403c' },
]

export const TOAST_SKIN_IDS = TOAST_SKIN_OPTIONS.map((item) => item.id)