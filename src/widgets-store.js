import { reactive, watch } from 'vue'
import { saveSettingsNow, settings } from './settings'

export const WIDGET_CATEGORIES = [
  { id: 'relationship', label: '关系与陪伴' },
  { id: 'photo', label: '照片' },
  { id: 'calendar', label: '日历' },
  { id: 'time', label: '时间' },
  { id: 'music', label: '音乐' },
  { id: 'habit', label: '打卡' },
  { id: 'life', label: '生活' },
  { id: 'decor', label: '氛围装饰' },
  { id: 'record', label: '记录' },
  { id: 'info', label: '信息' },
]

export const WIDGET_CATALOG = [
  { id: 'anniversary-card', label: '纪念日', category: 'relationship', w: 4, h: 2, icon: '♡', description: '在一起天数、日期和双人头像。' },
  { id: 'time-card', label: '时差', category: 'time', w: 2, h: 1, icon: '◷', description: '你与 TA 那边的当前时间。' },
  { id: 'link-card', label: '连接状态', category: 'relationship', w: 2, h: 1, icon: '♥', description: '显示当天的连接状态与爱心。' },
  { id: 'ta-today-card', label: 'TA 想对你说', category: 'relationship', w: 2, h: 2, icon: '❝', description: '每天从字卡库抽取留言。' },
  { id: 'music-widget', label: '音乐', category: 'music', w: 4, h: 2, icon: '♫', description: '显示当前歌曲、播放状态和控制按钮。' },
  { id: 'wish-widget', label: '心愿', category: 'life', w: 2, h: 1, icon: '✦', description: '显示心愿订单和待处理数量。' },
  { id: 'photo-carousel-card', label: '照片轮播', category: 'photo', w: 4, h: 2, icon: '▧', description: '轮流展示相册轮播合集中的照片。' },
  { id: 'photo-single-widget', label: '单张照片', category: 'photo', w: 2, h: 2, icon: '▣', description: '固定展示一张轮播合集照片。' },
  { id: 'polaroid-widget', label: '拍立得', category: 'photo', w: 2, h: 2, icon: '▣', description: '等边留白的拍立得相框，可自定义比例、边框颜色和说明文字。' },
  { id: 'week-calendar-widget', label: '周历', category: 'calendar', w: 4, h: 2, icon: '7', description: '显示从今天开始的七天日期。' },
  { id: 'month-calendar-widget', label: '月历', category: 'calendar', w: 4, h: 3, icon: '31', description: '显示当前月份和日期网格。' },
  { id: 'clock-widget', label: '时钟', category: 'time', w: 2, h: 1, icon: '◴', description: '数字时钟，可显示秒数。' },
  { id: 'countdown-widget', label: '倒计时', category: 'time', w: 2, h: 1, icon: '⌛', description: '从纪念日 APP 选择纪念日并倒数到下一次日期。' },
  { id: 'mail-widget', label: '未读信件', category: 'info', w: 2, h: 1, icon: '✉', description: '显示信箱来信数量。' },
  { id: 'lyrics-widget', label: '歌词摘句', category: 'music', w: 4, h: 2, icon: '♪', description: '显示当前歌曲的一句歌词。' },
  { id: 'music-vinyl-wide', label: '黑胶唱机', category: 'music', w: 4, h: 2, icon: '◉', description: '大黑胶配三行歌词，封面、底色、歌词都能改。' },
  { id: 'music-tv-wide', label: '复古电视', category: 'music', w: 4, h: 2, icon: '▬', description: '暗调屏幕风，封面晕染成背景，适合放氛围歌。' },
  { id: 'music-vinyl-square', label: '银胶方卡', category: 'music', w: 2, h: 2, icon: '◎', description: '方形金属唱片，点阵底纹，像一张随身贴纸。' },
  { id: 'music-disc-square', label: '唱片贴纸', category: 'music', w: 2, h: 2, icon: '●', description: '封面配一张小黑胶，点唱片就暂停。' },
  { id: 'habit-widget', label: '打卡墙', category: 'habit', w: 4, h: 2, icon: '▦', description: 'GitHub 风格热力图，按周查看每天的点亮记录。' },
  { id: 'ledger-widget', label: '记账概览', category: 'record', w: 2, h: 2, icon: '¥', description: '本月支出与预算进度，横条、圆环、极简三种样式。' },
  { id: 'music-mist-wide', label: '雾面唱片', category: 'music', w: 4, h: 2, icon: '❍', description: '封面糊成整片背景，小唱片半藏在照片后面。' },
  { id: 'clock-note-widget', label: '大字时钟', category: 'time', w: 4, h: 2, icon: '◷', description: '超大字时间配日期与心情小字，底部一句可自定义。' },
  { id: 'photo-mini-widget', label: '照片小卡', category: 'photo', w: 2, h: 2, icon: '❏', description: '三张照片自动轮播，翅膀、音符和手写标题。' },
  { id: 'photo-trio-wide', label: '三格照片', category: 'photo', w: 4, h: 2, icon: '▤', description: '三张拍立得并排，每张都能写一行小字。' },
  { id: 'weather-widget', label: '天气', category: 'info', w: 2, h: 2, icon: '☁', description: '自动显示当前设备所在地区的实时天气。' },
  { id: 'days-photo-widget', label: '在一起时间', category: 'relationship', w: 2, h: 2, icon: '◐', description: '照片垫底，角落写着在一起的天数。' },
  { id: 'couple-avatar-widget', label: '情侣头像', category: 'relationship', w: 2, h: 2, icon: '♡', description: '粉点底的情侣头像，名字和两句小告白。' },
  { id: 'couple-days-widget', label: '头像纪念日', category: 'relationship', w: 2, h: 2, icon: '✧', description: '灰调渐变，两枚头像和在一起的天数。' },
  { id: 'couple-snow-widget', label: '雾面飘雪', category: 'relationship', w: 2, h: 2, icon: '❄', description: '雾面照片配飘雪，写着在一起的日子。' },
  { id: 'couple-album-widget', label: '情侣相册', category: 'photo', w: 4, h: 2, icon: '▥', description: '两页照片摊成一本相册，右下角是第几天。' },
  { id: 'daily-note-mini', label: '日常便条 · 小', category: 'decor', w: 2, h: 2, icon: '❍', description: '圆头像配一张便条气泡，可选择便签 App 里的任意一张。' },
  { id: 'daily-note-wide', label: '日常便条 · 中', category: 'decor', w: 4, h: 2, icon: '❐', description: '头像加两条便条气泡，可选择便签 App 里的任意两张。' },
  { id: 'daily-note-large', label: '日常便条 · 大', category: 'decor', w: 2, h: 3, icon: '▣', description: '日期时间胶囊、头像与两条便签，可选择显示哪两张。' },
  { id: 'moments-widget', label: '朋友圈', category: 'life', w: 4, h: 3, icon: '𝕏', description: '实时显示联系人最新朋友圈，有新动态时亮起红点。' },
  { id: 'clock-mini-widget', label: '简约时钟 · 小', category: 'time', w: 2, h: 2, icon: '◷', description: '小表盘配大号时间，下面一行日期和星期。' },
  { id: 'clock-calendar-wide', label: '简约时钟日历 · 中', category: 'time', w: 4, h: 2, icon: '◷', description: '左边表盘右边时间，带一周小日历。' },
  { id: 'clock-calendar-large', label: '简约时钟日历 · 大', category: 'time', w: 3, h: 3, icon: '◷', description: '大表盘、大号时间和日期，留白更舒服。' },
  { id: 'memo-mini-widget', label: '备忘便签 · 小', category: 'life', w: 2, h: 2, icon: '❐', description: '撕纸照片配两个便签条目，内容跟着便签 App 走。' },
  { id: 'memo-wide-widget', label: '备忘便签 · 中', category: 'life', w: 4, h: 2, icon: '❐', description: '左边照片右边四条便签条目，内容跟着便签 App 走。' },
  { id: 'photo-calendar-widget', label: 'ins 相片日历', category: 'photo', w: 4, h: 2, icon: '▧', description: '黑底三张照片并排，照片可从照片 APP 或系统相册上传。' },
  { id: 'diary-note-widget', label: '简约日记便签', category: 'record', w: 4, h: 2, icon: '▤', description: '左上角日期、居中手写体，写一句想记下的话。' },
  { id: 'week-avatar-widget', label: 'ins 灰暴力熊周历', category: 'calendar', w: 4, h: 2, icon: '▦', description: '头像、天气、时间和一周七天，今天自动高亮。' },
  { id: 'week-strip-widget', label: 'ins 周历', category: 'calendar', w: 4, h: 2, icon: '≣', description: '圆头像配两句小字，底部 SUN 到 SAT 的高亮周条。' },
  { id: 'photo-halfmonth-widget', label: 'ins 照片半月历', category: 'calendar', w: 4, h: 2, icon: '▥', description: '两张照片、大号时间和半月日历，今天自动点亮。' },
  { id: 'time-panel-widget', label: '清新时间面板', category: 'time', w: 4, h: 2, icon: '☼', description: '整张自定义背景图，底部一行天气、温度、时间、日期和星期。' },
  { id: 'minimal-weather-time-widget', label: 'ins 简约时间天气', category: 'time', w: 4, h: 2, icon: '☁', description: '背景图加超大时间，角落是星期、温度和日期。' },
]

export const EXTRA_WIDGET_IDS = new Set([
  'music-vinyl-wide', 'music-tv-wide', 'music-vinyl-square', 'music-disc-square',
  'habit-widget', 'ledger-widget',
  'music-mist-wide', 'clock-note-widget', 'photo-mini-widget', 'photo-trio-wide',
  'weather-widget', 'days-photo-widget', 'couple-avatar-widget', 'couple-days-widget',
  'couple-snow-widget', 'couple-album-widget',
  'daily-note-mini', 'daily-note-wide', 'daily-note-large',
  'moments-widget',
  'clock-mini-widget', 'clock-calendar-wide', 'clock-calendar-large',
  'memo-mini-widget', 'memo-wide-widget', 'photo-calendar-widget', 'diary-note-widget',
  'week-avatar-widget', 'week-strip-widget', 'photo-halfmonth-widget',
  'time-panel-widget', 'minimal-weather-time-widget',
])

const MUSIC_COVER_FIELD = {
  key: 'cover',
  label: '播放器图片',
  type: 'image',
  note: '不设置时显示当前播放歌曲的封面',
}
const TIME_WIDGET_BACKGROUND_FIELDS = [
  { key: 'background', label: '背景图片', type: 'image' },
  { key: 'backgroundOpacity', label: '背景图不透明度', type: 'range', min: 0, max: 100, step: 1, suffix: '%' },
]

export const EXTRA_WIDGET_SCHEMA = {
  'music-vinyl-wide': [
    MUSIC_COVER_FIELD,
    { key: 'showLyric', label: '显示歌词', type: 'toggle' },
    { key: 'showProgress', label: '显示进度', type: 'toggle' },
    { key: 'accent', label: '唱针与按钮颜色', type: 'color' },
    { key: 'bg', label: '卡片底色', type: 'color' },
  ],
  'music-tv-wide': [
    MUSIC_COVER_FIELD,
    { key: 'showProgress', label: '显示进度', type: 'toggle' },
    { key: 'accent', label: '高光颜色', type: 'color' },
    { key: 'dim', label: '背景暗度', type: 'range', min: 30, max: 88, step: 1, suffix: '%' },
  ],
  'music-vinyl-square': [
    MUSIC_COVER_FIELD,
    { key: 'showInfo', label: '显示歌名', type: 'toggle' },
    { key: 'accent', label: '点缀颜色', type: 'color' },
    { key: 'bg', label: '卡片底色', type: 'color' },
  ],
  'music-disc-square': [
    MUSIC_COVER_FIELD,
    { key: 'showInfo', label: '显示歌名', type: 'toggle' },
    { key: 'discColor', label: '唱片颜色', type: 'color' },
    { key: 'bg', label: '卡片底色', type: 'color' },
  ],
  'habit-widget': [
    { key: 'title', label: '小标题', type: 'text', maxlength: 12 },
    { key: 'showTitle', label: '显示小标题', type: 'toggle' },
    { key: 'weeks', label: '热力图范围', type: 'select', options: [{ value: 4, label: '一个月 · 4 周' }, { value: 13, label: '三个月 · 13 周' }, { value: 26, label: '半年 · 26 周' }, { value: 39, label: '9 个月 · 39 周' }, { value: 53, label: '一年 · 53 周' }] },
    { key: 'accent', label: '热力颜色', type: 'color' },
    { key: 'useHistoryEstimate', label: '显示历史活跃度估算', type: 'toggle' },
  ],
  'ledger-widget': [
    { key: 'title', label: '标题', type: 'text', maxlength: 16 },
    { key: 'style', label: '样式', type: 'select', options: [{ value: 'bar', label: '横条进度' }, { value: 'ring', label: '圆环进度' }, { value: 'minimal', label: '极简数字' }] },
    { key: 'accent', label: '主色', type: 'color' },
  ],
  'music-mist-wide': [
    MUSIC_COVER_FIELD,
    { key: 'sign', label: '左下角小字', type: 'text', maxlength: 24 },
    { key: 'source', label: '歌曲来源', type: 'text', maxlength: 16, note: '留空时显示歌手名' },
    { key: 'blur', label: '背景模糊', type: 'range', min: 0, max: 60, step: 1, suffix: 'px' },
    { key: 'dim', label: '背景亮度', type: 'range', min: 20, max: 80, step: 1, suffix: '%' },
    { key: 'accent', label: '文字颜色', type: 'color' },
    { key: 'showProgress', label: '显示进度', type: 'toggle' },
  ],
  'clock-note-widget': [
    ...TIME_WIDGET_BACKGROUND_FIELDS,
    { key: 'mood', label: '右上角小字', type: 'text', maxlength: 24 },
    { key: 'sentence', label: '底部句子', type: 'text', maxlength: 40 },
    { key: 'use24Hour', label: '24 小时制', type: 'toggle' },
    { key: 'showSeconds', label: '显示秒数', type: 'toggle' },
    { key: 'accent', label: '文字颜色', type: 'color' },
  ],
  'photo-mini-widget': [
    { key: 'photo1', label: '照片 1', type: 'image' },
    { key: 'photo2', label: '照片 2', type: 'image' },
    { key: 'photo3', label: '照片 3', type: 'image' },
    { key: 'caption', label: '手写标题', type: 'text', maxlength: 24 },
    { key: 'interval', label: '轮播间隔', type: 'range', min: 2, max: 12, step: 1, suffix: ' 秒' },
    { key: 'doodle', label: '显示涂鸦装饰', type: 'toggle' },
    { key: 'frame', label: '卡片底色', type: 'color' },
  ],
  'photo-trio-wide': [
    { key: 'photo1', label: '照片 1', type: 'image' },
    { key: 'cap1', label: '照片 1 小字', type: 'text', maxlength: 18 },
    { key: 'photo2', label: '照片 2', type: 'image' },
    { key: 'cap2', label: '照片 2 小字', type: 'text', maxlength: 18 },
    { key: 'photo3', label: '照片 3', type: 'image' },
    { key: 'cap3', label: '照片 3 小字', type: 'text', maxlength: 18 },
    { key: 'doodle', label: '显示涂鸦装饰', type: 'toggle' },
    { key: 'bg', label: '卡片底色', type: 'color' },
  ],
  'weather-widget': [
    { key: 'background', label: '背景图片', type: 'image' },
    { key: 'backgroundOpacity', label: '背景图片不透明度', type: 'range', min: 0, max: 100, step: 1, suffix: '%' },
    { key: 'weatherCity', label: '天气城市', type: 'weatherCity' },
    { key: 'avatar1', label: '左上头像', type: 'image' },
    { key: 'avatar2', label: '右下头像', type: 'image' },
    { key: 'note', label: '想说的话', type: 'text', maxlength: 26 },
  ],
  'days-photo-widget': [
    { key: 'memorialId', label: '显示哪个纪念日', type: 'memorial' },
    { key: 'photo', label: '背景照片', type: 'image' },
    { key: 'backgroundOpacity', label: '背景照片不透明度', type: 'range', min: 0, max: 100, step: 1, suffix: '%' },
    { key: 'label', label: '右下小字', type: 'text', maxlength: 14 },
    { key: 'monthText', label: '右上月份', type: 'text', maxlength: 10, note: '留空自动显示当前年月' },
    { key: 'daysText', label: '天数', type: 'text', maxlength: 6, note: '留空自动按纪念日计算' },
  ],
  'couple-avatar-widget': [
    { key: 'avatar1', label: '左边头像', type: 'image' },
    { key: 'avatar2', label: '右边头像', type: 'image' },
    { key: 'name1', label: '左边名字', type: 'text', maxlength: 10 },
    { key: 'name2', label: '右边名字', type: 'text', maxlength: 10 },
    { key: 'pill1', label: '浅色小胶囊', type: 'text', maxlength: 20 },
    { key: 'pill2', label: '深色小胶囊', type: 'text', maxlength: 24 },
    { key: 'bg', label: '卡片底色', type: 'color' },
  ],
  'couple-days-widget': [
    { key: 'memorialId', label: '显示哪个纪念日', type: 'memorial' },
    ...TIME_WIDGET_BACKGROUND_FIELDS,
    { key: 'avatar1', label: '左边头像', type: 'image' },
    { key: 'avatar2', label: '右边头像', type: 'image' },
    { key: 'caption', label: '名字小字', type: 'text', maxlength: 20 },
    { key: 'daysText', label: '天数', type: 'text', maxlength: 6, note: '留空自动按纪念日计算' },
    { key: 'dateText', label: '底部日期', type: 'text', maxlength: 12, note: '留空自动读取纪念日' },
  ],
  'couple-snow-widget': [
    { key: 'memorialId', label: '显示哪个纪念日', type: 'memorial' },
    { key: 'photo', label: '背景照片', type: 'image' },
    { key: 'backgroundOpacity', label: '背景照片不透明度', type: 'range', min: 0, max: 100, step: 1, suffix: '%' },
    { key: 'avatar1', label: '左边头像', type: 'image' },
    { key: 'avatar2', label: '右边头像', type: 'image' },
    { key: 'caption', label: '中间小字', type: 'text', maxlength: 16 },
    { key: 'daysText', label: '天数', type: 'text', maxlength: 6, note: '留空自动按纪念日计算' },
    { key: 'snow', label: '下雪动画', type: 'toggle' },
  ],
  'couple-album-widget': [
    { key: 'memorialId', label: '显示哪个纪念日', type: 'memorial' },
    { key: 'photo1', label: '左页照片', type: 'image' },
    { key: 'photo2', label: '右页照片', type: 'image' },
    { key: 'caption', label: '左下小字', type: 'text', maxlength: 18 },
    { key: 'daysText', label: '右下天数', type: 'text', maxlength: 6, note: '留空自动按纪念日计算' },
  ],
  'daily-note-mini': [
    { key: 'background', label: '背景图片', type: 'image' },
    { key: 'backgroundOpacity', label: '背景图片不透明度', type: 'range', min: 0, max: 100, step: 1, suffix: '%' },
    { key: 'showConfetti', label: '显示点缀', type: 'toggle' },
    { key: 'photo', label: '头像照片', type: 'image' },
    { key: 'stickyNoteId', label: '显示哪张便签', type: 'stickyNote' },
    { key: 'tag', label: '小标签', type: 'text', maxlength: 12 },
    { key: 'note', label: '备用文案', type: 'text', maxlength: 34, note: '便签 App 里有内容时，优先显示便签' },
    { key: 'accent', label: '点缀颜色', type: 'color' },
  ],
  'daily-note-wide': [
    { key: 'background', label: '背景图片', type: 'image' },
    { key: 'backgroundOpacity', label: '背景图片不透明度', type: 'range', min: 0, max: 100, step: 1, suffix: '%' },
    { key: 'showConfetti', label: '显示点缀', type: 'toggle' },
    { key: 'photo', label: '头像照片', type: 'image' },
    { key: 'stickyNoteId', label: '第一条显示哪张便签', type: 'stickyNote' },
    { key: 'stickyNoteId2', label: '第二条显示哪张便签', type: 'stickyNote' },
    { key: 'tag', label: '小标签', type: 'text', maxlength: 12 },
    { key: 'note1', label: '备用文案一', type: 'text', maxlength: 34, note: '便签 App 里有内容时，优先显示所选便签' },
    { key: 'note2', label: '备用文案二', type: 'text', maxlength: 34 },
    { key: 'accent', label: '点缀颜色', type: 'color' },
  ],
  'daily-note-large': [
    { key: 'background', label: '背景图片', type: 'image' },
    { key: 'backgroundOpacity', label: '背景图片不透明度', type: 'range', min: 0, max: 100, step: 1, suffix: '%' },
    { key: 'showConfetti', label: '显示点缀', type: 'toggle' },
    { key: 'photo', label: '头像照片', type: 'image' },
    { key: 'stickyNoteId', label: '第一条显示哪张便签', type: 'stickyNote' },
    { key: 'stickyNoteId2', label: '第二条显示哪张便签', type: 'stickyNote' },
    { key: 'note1', label: '备用文案一', type: 'text', maxlength: 34, note: '便签 App 里有内容时，优先显示所选便签' },
    { key: 'note2', label: '备用文案二', type: 'text', maxlength: 34 },
    { key: 'showSeconds', label: '显示秒数', type: 'toggle' },
    { key: 'accent', label: '点缀颜色', type: 'color' },
  ],
  'moments-widget': [
    {
      key: 'backgroundMode',
      label: '组件背景',
      type: 'select',
      options: [
        { value: 'transparent', label: '透明底' },
        { value: 'white', label: '白底' },
        { value: 'image', label: '自定义背景图' },
      ],
    },
    { key: 'background', label: '组件背景图', type: 'image', note: '背景选择“自定义背景图”时生效' },
    { key: 'backgroundOpacity', label: '背景图不透明度', type: 'range', min: 0, max: 100, step: 1, suffix: '%', showWhen: { key: 'backgroundMode', value: 'image' } },
    { key: 'showText', label: '显示朋友圈正文', type: 'toggle' },
    { key: 'showMedia', label: '显示朋友圈配图', type: 'toggle' },
  ],
  'clock-widget': [
    ...TIME_WIDGET_BACKGROUND_FIELDS,
    { key: 'accent', label: '文字颜色', type: 'color' },
  ],
  'countdown-widget': [
    ...TIME_WIDGET_BACKGROUND_FIELDS,
    { key: 'accent', label: '文字颜色', type: 'color' },
  ],
  'clock-mini-widget': [
    { key: 'showClock', label: '显示表盘', type: 'toggle' },
    { key: 'showSeconds', label: '显示秒数', type: 'toggle' },
    ...TIME_WIDGET_BACKGROUND_FIELDS,
    { key: 'accent', label: '文字颜色', type: 'color' },
    { key: 'bg', label: '卡片底色', type: 'color' },
  ],
  'clock-calendar-wide': [
    { key: 'showClock', label: '显示表盘', type: 'toggle' },
    { key: 'showSeconds', label: '显示秒数', type: 'toggle' },
    { key: 'showWeek', label: '显示一周日期', type: 'toggle' },
    ...TIME_WIDGET_BACKGROUND_FIELDS,
    { key: 'accent', label: '文字颜色', type: 'color' },
    { key: 'bg', label: '卡片底色', type: 'color' },
  ],
  'clock-calendar-large': [
    { key: 'showClock', label: '显示表盘', type: 'toggle' },
    { key: 'showSeconds', label: '显示秒数', type: 'toggle' },
    { key: 'showWeek', label: '显示一周日期', type: 'toggle' },
    ...TIME_WIDGET_BACKGROUND_FIELDS,
    { key: 'accent', label: '文字颜色', type: 'color' },
    { key: 'bg', label: '卡片底色', type: 'color' },
  ],
  'memo-mini-widget': [
    { key: 'stickyNoteId', label: '显示哪张便签', type: 'stickyNote', note: '便签 App 里的内容会按行拆成条目，小型显示前 2 行' },
    { key: 'showPhoto', label: '显示便签照片', type: 'toggle' },
    { key: 'photo', label: '便签照片', type: 'image' },
    { key: 'background', label: '组件背景图', type: 'image' },
    { key: 'backgroundOpacity', label: '背景图不透明度', type: 'range', min: 0, max: 100, step: 1, suffix: '%' },
    { key: 'day', label: '大号日期', type: 'text', maxlength: 4 },
    { key: 'month', label: '右侧数字', type: 'text', maxlength: 4 },
    { key: 'year', label: '年份', type: 'text', maxlength: 8 },
    { key: 'accent', label: '墨水颜色', type: 'color' },
  ],
  'memo-wide-widget': [
    { key: 'stickyNoteId', label: '显示哪张便签', type: 'stickyNote', note: '便签 App 里的内容会按行拆成条目，中型显示前 4 行' },
    { key: 'showPhoto', label: '显示便签照片', type: 'toggle' },
    { key: 'photo', label: '便签照片', type: 'image' },
    { key: 'background', label: '组件背景图', type: 'image' },
    { key: 'backgroundOpacity', label: '背景图不透明度', type: 'range', min: 0, max: 100, step: 1, suffix: '%' },
    { key: 'day', label: '大号日期', type: 'text', maxlength: 4 },
    { key: 'month', label: '右侧数字', type: 'text', maxlength: 4 },
    { key: 'year', label: '年份', type: 'text', maxlength: 8 },
    { key: 'accent', label: '墨水颜色', type: 'color' },
  ],
  'photo-calendar-widget': [
    { key: 'photo1', label: '照片 1', type: 'image', note: '可从照片 APP 选择，也可点击预览图从系统相册上传' },
    { key: 'photo2', label: '照片 2', type: 'image', note: '可从照片 APP 选择，也可点击预览图从系统相册上传' },
    { key: 'photo3', label: '照片 3', type: 'image', note: '可从照片 APP 选择，也可点击预览图从系统相册上传' },
    { key: 'leftLabel', label: '左侧胶囊文字', type: 'text', maxlength: 12 },
    { key: 'caption', label: '小字文案', type: 'text', maxlength: 40 },
    { key: 'showHeart', label: '显示爱心胶囊', type: 'toggle' },
  ],
  'diary-note-widget': [
    { key: 'dateText', label: '日期', type: 'text', maxlength: 8, note: '留空时显示今天的 日/月' },
    { key: 'text', label: '日记文案', type: 'textarea', maxlength: 90 },
    { key: 'showIcon', label: '显示日历图标', type: 'toggle' },
    { key: 'accent', label: '文字颜色', type: 'color' },
    { key: 'bg', label: '卡片底色', type: 'color' },
  ],
  'week-avatar-widget': [
    { key: 'avatar1', label: '头像照片', type: 'image' },
    { key: 'note', label: '小字文案', type: 'text', maxlength: 30 },
    { key: 'showWeather', label: '显示天气', type: 'toggle' },
    { key: 'weatherCity', label: '天气城市', type: 'weatherCity' },
    { key: 'showTime', label: '显示时间', type: 'toggle' },
    { key: 'accent', label: '文字颜色', type: 'color' },
    { key: 'bg', label: '卡片底色', type: 'color' },
  ],
  'week-strip-widget': [
    { key: 'avatar1', label: '头像照片', type: 'image' },
    { key: 'line1', label: '装饰小字', type: 'text', maxlength: 34 },
    { key: 'line2', label: '英文小句', type: 'text', maxlength: 34 },
    { key: 'startSunday', label: '从周日开始', type: 'toggle' },
    { key: 'accent', label: '文字颜色', type: 'color' },
    { key: 'bg', label: '卡片底色', type: 'color' },
  ],
  'photo-halfmonth-widget': [
    { key: 'photo1', label: '左上照片', type: 'image' },
    { key: 'photo2', label: '右下照片', type: 'image' },
    { key: 'showSeconds', label: '显示秒数', type: 'toggle' },
    { key: 'accent', label: '文字颜色', type: 'color' },
    { key: 'bg', label: '卡片底色', type: 'color' },
  ],
  'time-panel-widget': [
    { key: 'background', label: '背景图片', type: 'image' },
    { key: 'backgroundOpacity', label: '背景图片不透明度', type: 'range', min: 0, max: 100, step: 1, suffix: '%' },
    { key: 'line1', label: '第一行小字', type: 'text', maxlength: 34 },
    { key: 'line2', label: '第二行小字', type: 'text', maxlength: 34 },
    { key: 'showWeather', label: '显示天气', type: 'toggle' },
    { key: 'weatherCity', label: '天气城市', type: 'weatherCity' },
    { key: 'dim', label: '白色蒙层', type: 'range', min: 0, max: 70, step: 1, suffix: '%' },
    { key: 'accent', label: '文字颜色', type: 'color' },
  ],
  'minimal-weather-time-widget': [
    { key: 'background', label: '背景图片', type: 'image' },
    { key: 'backgroundOpacity', label: '背景图片不透明度', type: 'range', min: 0, max: 100, step: 1, suffix: '%' },
    { key: 'showSeconds', label: '显示秒数', type: 'toggle' },
    { key: 'showWeather', label: '显示天气', type: 'toggle' },
    { key: 'weatherCity', label: '天气城市', type: 'weatherCity' },
    { key: 'dim', label: '背景暗度', type: 'range', min: 0, max: 70, step: 1, suffix: '%' },
    { key: 'accent', label: '文字颜色', type: 'color' },
  ],
}

export const WIDGET_BY_ID = Object.fromEntries(WIDGET_CATALOG.map((item) => [item.id, item]))
const STORAGE_KEY = 'zhengdu_widget_app_v1'

const DEFAULT_CONFIGS = {
  'photo-carousel-card': { photoIds: [] },
  'photo-single-widget': { photoId: '', photoIndex: 0, caption: '', fit: 'cover' },
  'week-calendar-widget': { showMonth: true, weekStartsMonday: true },
  'month-calendar-widget': { showWeekday: true },
  'clock-widget': { use24Hour: true, showSeconds: true, label: '现在', background: '', backgroundOpacity: 100, accent: '' },
  'countdown-widget': { title: '下一次见面', date: '', note: '', memorialId: '', background: '', backgroundOpacity: 100, accent: '' },
  'mail-widget': { title: '未读来信', emptyText: '信箱很安静' },
  'lyrics-widget': { title: '此刻在听' },
  'music-vinyl-wide': { cover: '', showLyric: true, showProgress: true, accent: '#1d1c1a', bg: '#fbf8f2' },
  'music-tv-wide': { cover: '', showProgress: true, accent: '#8ec9f0', dim: 62 },
  'music-vinyl-square': { cover: '', showInfo: false, accent: '#9a9a9a', bg: '#f6f4ef' },
  'music-disc-square': { cover: '', showInfo: false, discColor: '#141414', bg: '#f7f4ee' },
  'habit-widget': { title: '坚持', showTitle: true, weeks: 53, accent: '#c9a16b', useHistoryEstimate: true },
  'ledger-widget': { title: '本月支出', style: 'bar', accent: '#c08a72' },
  'music-mist-wide': { cover: '', sign: 'LOOKING FORWARD', source: '', blur: 26, dim: 42, accent: '#3f3d3a', showProgress: true },
  'clock-note-widget': { background: '', backgroundOpacity: 100, mood: '呆萌猫猫头', sentence: 'Can i get a kiss? ☆ *:.', use24Hour: true, showSeconds: false, accent: '#161616' },
  'photo-mini-widget': { photo1: '', photo2: '', photo3: '', caption: 'About Us', interval: 4, doodle: true, frame: '#ffffff' },
  'photo-trio-wide': { photo1: '', photo2: '', photo3: '', cap1: 'my daily', cap2: 'about us', cap3: 'wish', doodle: true, bg: '#ffffff' },
  'weather-widget': { background: '', backgroundOpacity: 52, avatar1: '', avatar2: '', note: '사랑해요 ♡' },
  'polaroid-widget': { photoId: '', ratio: '1:1', borderColor: '#ffffff', showCaption: true, caption: '', rotation: 0, fit: 'cover' },
  'days-photo-widget': { memorialId: '', photo: '', backgroundOpacity: 100, label: '和宝宝♡', monthText: '', daysText: '' },
  'couple-avatar-widget': { avatar1: '', avatar2: '', name1: 'nana', name2: 'bobo', pill1: 'I love you ♡', pill2: 'I want you to want me', bg: '#f7dede' },
  'couple-days-widget': { memorialId: '', background: '', backgroundOpacity: 100, avatar1: '', avatar2: '', caption: 'with puppy ♡', daysText: '', dateText: '' },
  'couple-snow-widget': { memorialId: '', photo: '', backgroundOpacity: 80, avatar1: '', avatar2: '', caption: '和宝宝在一起', daysText: '', snow: true },
  'couple-album-widget': { memorialId: '', photo1: '', photo2: '', caption: 'love you ...', daysText: '' },
  'daily-note-mini': { background: '', backgroundOpacity: 58, showConfetti: true, photo: '', stickyNoteId: '', tag: 'daily', note: 'Hug ˚o O ˚', accent: '#a9c7d9' },
  'daily-note-wide': { background: '', backgroundOpacity: 58, showConfetti: true, photo: '', stickyNoteId: '', stickyNoteId2: '', tag: 'daily', note1: 'Hug ˚o O ˚ ✧', note2: 'Stop on a certain days ۰۪۫*', accent: '#a9c7d9' },
  'daily-note-large': { background: '', backgroundOpacity: 58, showConfetti: true, photo: '', stickyNoteId: '', stickyNoteId2: '', note1: 'Hug ˚o O ˚ ✧', note2: 'Stop on a certain days ۰۪۫*', showSeconds: true, accent: '#a9c7d9' },
  'moments-widget': { backgroundMode: 'transparent', background: '', backgroundOpacity: 100, showText: true, showMedia: true },
  'clock-mini-widget': { showClock: true, showSeconds: true, background: '', backgroundOpacity: 100, accent: '#171717', bg: '#ffffff' },
  'clock-calendar-wide': { showClock: true, showSeconds: true, showWeek: true, background: '', backgroundOpacity: 100, accent: '#171717', bg: '#ffffff' },
  'clock-calendar-large': { showClock: true, showSeconds: true, showWeek: true, background: '', backgroundOpacity: 100, accent: '#171717', bg: '#ffffff' },
  'memo-mini-widget': { stickyNoteId: '', showPhoto: true, photo: '', background: '', backgroundOpacity: 72, day: '12', month: '11', year: '2026', line1: 'Cool—', line2: 'First Choice ☺', accent: '#1b1b1b' },
  'memo-wide-widget': { stickyNoteId: '', showPhoto: true, photo: '', background: '', backgroundOpacity: 72, day: '12', month: '11', year: '2026', line1: 'Cool—', line2: 'First Choice ☺', line3: 'yummy', line4: 'WeChat ♡', accent: '#1b1b1b' },
  'photo-calendar-widget': { photo1: '', photo2: '', photo3: '', leftLabel: 'Return', caption: '百事都可愛，日子像旋轉木馬', showHeart: true },
  'diary-note-widget': { dateText: '', text: 'The family\nis more important\nthan the dream', showIcon: true, accent: '#171717', bg: '#ffffff' },
  'week-avatar-widget': { avatar1: '', note: '「데이트 with Martin」♡', showWeather: true, showTime: true, accent: '#171717', bg: '#ffffff' },
  'week-strip-widget': { avatar1: '', line1: '☆ ʺˑˑ許願你一直在 ‖· 0:10_。', line2: 'Negative out, positive in.', startSunday: true, accent: '#171717', bg: '#ffffff' },
  'photo-halfmonth-widget': { photo1: '', photo2: '', showSeconds: true, accent: '#171717', bg: '#ffffff' },
  'time-panel-widget': { background: '', backgroundOpacity: 100, line1: '⋆｡°✩ 오늘 하루도 행복하세요 ✩°｡⋆', line2: '⋆｡°✩ 안녕하세요 ♡⋆', showWeather: true, dim: 26, accent: '' },
  'minimal-weather-time-widget': { background: '', backgroundOpacity: 100, showSeconds: true, showWeather: true, dim: 28, accent: '' },
}

function loadStore() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    return {
      configs: saved && typeof saved.configs === 'object' && !Array.isArray(saved.configs) ? saved.configs : {},
      sizes: saved && typeof saved.sizes === 'object' && !Array.isArray(saved.sizes) ? saved.sizes : {},
      rounding: saved && typeof saved.rounding === 'object' && !Array.isArray(saved.rounding) ? saved.rounding : {},
    }
  } catch {
    return { configs: {}, sizes: {}, rounding: {} }
  }
}

export const widgetState = reactive(loadStore())
export const widgetPlacement = reactive({ active: false, id: '', originalLayout: null, isNew: false })

function saveWidgetStateNow() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(widgetState)) } catch {}
}

export function widgetConfig(id) {
  return { ...(DEFAULT_CONFIGS[id] || {}), ...(widgetState.configs[id] || {}) }
}
export function updateWidgetConfig(id, patch = {}) {
  if (!WIDGET_BY_ID[id]) return
  widgetState.configs[id] = { ...widgetConfig(id), ...patch }
}
export function parseWidgetSize(value, fallback = { w: 2, h: 2 }) {
  const match = String(value || '').trim().match(/^([1-4])\s*[xX×]\s*([1-8])$/)
  if (!match) return { ...fallback }
  return { w: Number(match[1]), h: Number(match[2]) }
}
export function widgetRounding(id) {
  if (id === 'photo-single-widget' || id === 'photo-mini-widget' || id === 'polaroid-widget') return { enabled: false, radius: 0 }
  const saved = widgetState.rounding?.[id]
  if (saved && typeof saved === 'object') {
    return {
      enabled: saved.enabled !== false,
      radius: Math.max(0, Math.min(40, Number(saved.radius) || 0)),
    }
  }
  return { enabled: true, radius: 20 }
}
export function widgetRadius(id) {
  const value = widgetRounding(id)
  return value.enabled ? value.radius : 0
}
export function setWidgetRounding(id, patch = {}) {
  const current = widgetRounding(id)
  const next = {
    enabled: patch.enabled === undefined ? current.enabled : Boolean(patch.enabled),
    radius: patch.radius === undefined ? current.radius : Math.max(0, Math.min(40, Number(patch.radius) || 0)),
  }
  if (!next.radius) next.radius = current.radius || 20
  widgetState.rounding[id] = next
}
export function widgetSize(id) {
  const fallback = WIDGET_BY_ID[id] || { w: 2, h: 2 }
  const saved = widgetState.sizes[id]
  return saved && Number(saved.w) && Number(saved.h)
    ? { w: Math.max(1, Math.min(4, Number(saved.w))), h: Math.max(1, Math.min(8, Number(saved.h))) }
    : { w: fallback.w, h: fallback.h }
}
export function setWidgetSize(id, size) {
  const parsed = typeof size === 'string' ? parseWidgetSize(size, widgetSize(id)) : size
  const next = {
    w: Math.max(1, Math.min(4, Math.floor(Number(parsed?.w) || 2))),
    h: Math.max(1, Math.min(8, Math.floor(Number(parsed?.h) || 2))),
  }
  widgetState.sizes[id] = next
  const item = (settings.homeLayout || []).find((entry) => entry.id === id)
  if (item) {
    item.w = next.w
    item.h = next.h
    settings.homeLayout = [...settings.homeLayout]
  }
  return next
}
export function isWidgetAdded(id) {
  return (settings.homeLayout || []).some((item) => item.id === id)
}
function setHomeLayoutHidden(id, hidden) {
  if (!id) return
  const next = new Set(Array.isArray(settings.homeLayoutHiddenIds) ? settings.homeLayoutHiddenIds : [])
  if (hidden) next.add(id)
  else next.delete(id)
  settings.homeLayoutHiddenIds = [...next]
}
export function addWidget(id, page = 0) {
  if (!WIDGET_BY_ID[id] || isWidgetAdded(id)) return false
  const layout = Array.isArray(settings.homeLayout) ? [...settings.homeLayout] : []
  const targetPage = Math.max(0, Math.floor(Number(page) || 0))
  const size = widgetSize(id)
  layout.push({ id, page: targetPage, x: 0, y: 0, w: size.w, h: size.h })
  settings.homeLayout = layout
  setHomeLayoutHidden(id, false)
  saveSettingsNow()
  return true
}
export function removeWidget(id) {
  if (!isWidgetAdded(id)) return false
  settings.homeLayout = (settings.homeLayout || []).filter((item) => item.id !== id)
  setHomeLayoutHidden(id, true)
  saveSettingsNow()
  return true
}
export function toggleWidget(id) {
  return isWidgetAdded(id) ? removeWidget(id) : addWidget(id)
}
export function setWidgetPage(id, page) {
  const item = (settings.homeLayout || []).find((entry) => entry.id === id)
  if (!item) return false
  item.page = Math.max(0, Math.floor(Number(page) || 0))
  item.x = 0
  item.y = 0
  settings.homeLayout = [...settings.homeLayout]
  saveSettingsNow()
  return true
}
export function beginWidgetPlacement(id, isNew = false) {
  if (!WIDGET_BY_ID[id]) return false
  if (!isWidgetAdded(id)) addWidget(id)
  widgetPlacement.originalLayout = JSON.parse(JSON.stringify(settings.homeLayout || []))
  widgetPlacement.id = id
  widgetPlacement.isNew = Boolean(isNew)
  widgetPlacement.active = true
  return true
}
export function confirmWidgetPlacement() {
  widgetPlacement.active = false
  widgetPlacement.id = ''
  widgetPlacement.originalLayout = null
  widgetPlacement.isNew = false
  saveSettingsNow()
}
export function cancelWidgetPlacement() {
  if (Array.isArray(widgetPlacement.originalLayout)) settings.homeLayout = widgetPlacement.originalLayout
  widgetPlacement.active = false
  widgetPlacement.id = ''
  widgetPlacement.originalLayout = null
  widgetPlacement.isNew = false
  saveSettingsNow()
}
export function widgetPage(id) {
  return Math.max(0, Math.floor(Number((settings.homeLayout || []).find((item) => item.id === id)?.page) || 0))
}
export function currentLyricLine(lyric, currentTime = 0) {
  const lines = []
  for (const raw of String(lyric || '').split(/\r?\n/)) {
    const match = raw.match(/^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)$/)
    if (!match) continue
    const text = String(match[4] || '').trim()
    if (text) lines.push({ time: Number(match[1]) * 60 + Number(match[2]) + Number(`0.${match[3] || 0}`), text })
  }
  if (!lines.length) return ''
  let hit = lines[0].text
  for (const line of lines) {
    if (line.time <= Number(currentTime) + 0.15) hit = line.text
    else break
  }
  return hit
}

watch(widgetState, saveWidgetStateNow, { deep: true })
