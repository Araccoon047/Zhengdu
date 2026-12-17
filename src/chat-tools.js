export const CHAT_TOOL_CATALOG = [
  {
    id: 'batchSend',
    label: '发多条',
    icon: 'multi',
    category: '消息与媒体',
    description: '把文字、图片、表情等先放进预存栏，确认后按顺序逐条发送；最后一条发送完成后才触发联系人回复。',
  },
  {
    id: 'photo',
    label: '照片',
    icon: 'photo',
    category: '消息与媒体',
    description: '从设备选择并发送照片；点击聊天中的照片可放大查看。',
  },
  {
    id: 'gift',
    label: '礼物',
    icon: 'gift',
    category: '消息与媒体',
    description: '打开心意集市选择商品、许愿或送礼，与「我想要这个！」共用商品库和心愿单。',
  },
  {
    id: 'nudge',
    label: '拍一拍',
    icon: 'nudge',
    category: '消息与媒体',
    description: '选择动作和前置符号发送拍一拍；联系人也可能主动拍你。',
  },
  {
    id: 'listenTogether',
    label: '邀请一起听歌',
    icon: 'music',
    category: '消息与媒体',
    description: '向当前联系人发出一起听歌邀请，对方接受后随机播放一首音乐。',
  },
  {
    id: 'voiceCall',
    label: '语音电话',
    icon: 'phone',
    category: '消息与媒体',
    description: '发起语音通话；刷新页面不会挂断，手动结束后双方聊天中都会留下通话时长气泡。',
  },
  {
    id: 'videoCall',
    label: '视频电话',
    icon: 'video',
    category: '消息与媒体',
    description: '发起视频通话；刷新页面不会挂断，手动结束后双方聊天中都会留下通话时长气泡。',
  },
  {
    id: 'transfer',
    label: '转账',
    icon: 'transfer',
    category: '消息与媒体',
    description: '打开转账弹窗，支持我/TA 转账、常用金额、随机金额、自定义金额、留言和转账封面。',
  },
  {
    id: 'decision',
    label: '帮我决定',
    icon: 'scale',
    category: '辅助工具',
    description: '输入问题和候选项，让 TA 随机选择一个或多个结果；结果可以先预览，再发送到聊天。',
    hint: '随机抽取问题结果',
  },
  {
    id: 'ask',
    label: '问问他',
    icon: 'chatQuestion',
    category: '辅助工具',
    description: '出单选题、多选题、文字题、满意度或意愿度题给 TA；TA 会在设定时间后作答，并把结果留在问答卡里。',
    hint: '让 TA 回答你的问题',
  },
  {
    id: 'search',
    label: '搜索记录',
    icon: 'search',
    category: '辅助工具',
    description: '按关键词和日期搜索当前会话，点击结果即可定位到原消息。',
    hint: '按关键词和日期搜索',
  },
]

function clampInteger(value, min, max, fallback) {
  const number = Math.round(Number(value))
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}

export function createDefaultChatToolSettings() {
  return {
    enabled: Object.fromEntries(CHAT_TOOL_CATALOG.map((tool) => [tool.id, true])),
    decisionDefaultCount: 1,
    decisionDefaultSeconds: 2,
    decisionHistoryLimit: 30,
    searchResultLimit: 80,
  }
}

export function normalizeChatToolSettings(source = {}) {
  const defaults = createDefaultChatToolSettings()
  const value = source && typeof source === 'object' ? source : {}
  const enabledSource = value.enabled && typeof value.enabled === 'object' ? value.enabled : {}
  return {
    enabled: Object.fromEntries(
      CHAT_TOOL_CATALOG.map((tool) => [tool.id, enabledSource[tool.id] !== false])
    ),
    decisionDefaultCount: clampInteger(value.decisionDefaultCount, 1, 10, defaults.decisionDefaultCount),
    decisionDefaultSeconds: clampInteger(value.decisionDefaultSeconds, 1, 10, defaults.decisionDefaultSeconds),
    decisionHistoryLimit: clampInteger(value.decisionHistoryLimit, 10, 200, defaults.decisionHistoryLimit),
    searchResultLimit: clampInteger(value.searchResultLimit, 10, 200, defaults.searchResultLimit),
  }
}

export function isChatToolEnabled(toolSettings, id) {
  return toolSettings?.enabled?.[id] !== false
}
