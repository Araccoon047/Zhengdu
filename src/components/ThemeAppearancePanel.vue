<script setup>
import { ref, computed, onUnmounted } from 'vue'
import { settings, SITE_THEMES, saveSettingsNow } from '../settings'
import { chatState, contactById, contactDisplayName, updateContact } from '../chat'
import { imageFileToOriginalDataUrl } from '../image-utils'
import { avatarFrameStyle, resolveAvatarFrameSkinCss } from '../avatar-frame-style'
import { BUILTIN_AVATAR_FRAME_SKINS, BUILTIN_BUBBLE_SKINS } from '../theme/skins'
import { STATUS_BUBBLE_SKIN_OPTIONS, transferCardSkinOptions } from '../theme/card-skins'

const props = defineProps({
  contact: { type: Object, default: null },
})

const notice = ref('')
let noticeTimer = 0

function showNotice(text) {
  notice.value = text
  clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => { notice.value = '' }, 2000)
}

onUnmounted(() => clearTimeout(noticeTimer))

const bubbleSkinChoices = computed(() => [...BUILTIN_BUBBLE_SKINS, ...(settings.customBubbleSkins || [])])
const avatarFrameChoices = computed(() => [...BUILTIN_AVATAR_FRAME_SKINS, ...(settings.customAvatarFrameSkins || [])])
const transferSkinChoices = computed(() => transferCardSkinOptions(SITE_THEMES))
const selectedBubbleSkinCss = computed(
  () => bubbleSkinChoices.value.find((skin) => skin.id === settings.chatBubbleSkin)?.css || ''
)

const customBubbleName = ref('')
const customBubbleCss = ref('')
const customFrameName = ref('')
const customFrameCss = ref('')
const imageFramePresetName = ref('')

function addCustomBubbleSkin() {
  const name = customBubbleName.value.trim()
  const css = customBubbleCss.value.trim()
  if (!name || !css) {
    showNotice('请填写气泡名称和 CSS')
    return
  }
  const skin = { id: `bubble-custom-${Date.now()}`, name: name.slice(0, 24), css }
  settings.customBubbleSkins = [...(settings.customBubbleSkins || []), skin]
  settings.chatBubbleSkin = skin.id
  customBubbleName.value = ''
  customBubbleCss.value = ''
  saveSettingsNow()
  showNotice('已添加并应用气泡皮肤')
}

function removeCustomBubbleSkin(id) {
  settings.customBubbleSkins = (settings.customBubbleSkins || []).filter((skin) => skin.id !== id)
  if (settings.chatBubbleSkin === id) settings.chatBubbleSkin = 'default'
  saveSettingsNow()
  showNotice('已删除气泡皮肤')
}

const frameTargetType = ref(props.contact ? 'contact' : 'user')
const frameContactId = ref(props.contact?.id || chatState.contacts[0]?.id || '')
const frameTargetContact = computed(() => {
  if (frameTargetType.value === 'contact' && props.contact && frameContactId.value === props.contact.id) {
    return props.contact
  }
  return contactById(frameContactId.value) || chatState.contacts[0] || null
})
const frameTargetLabel = computed(() =>
  frameTargetType.value === 'user' ? (settings.userName || '我') : contactDisplayName(frameTargetContact.value)
)
const frameTargetImage = computed(() =>
  frameTargetType.value === 'user' ? settings.userAvatarFrame || '' : frameTargetContact.value?.avatarFrame || ''
)
const frameAvatarImage = computed(() =>
  frameTargetType.value === 'user' ? settings.anniversaryAvatarB || '' : frameTargetContact.value?.avatarImage || ''
)
const frameAvatarFallback = computed(() =>
  frameTargetType.value === 'user' ? '我' : (frameTargetContact.value?.avatar || 'TA')
)
const frameTargetStyle = computed(() =>
  avatarFrameStyle(frameTargetType.value === 'user'
    ? {
        avatarFrameOffsetX: settings.userAvatarFrameOffsetX,
        avatarFrameOffsetY: settings.userAvatarFrameOffsetY,
        avatarFrameScale: settings.userAvatarFrameScale,
      }
    : frameTargetContact.value || {})
)

function getFrameTargetValue(key) {
  if (frameTargetType.value === 'user') {
    return settings[`user${key[0].toUpperCase()}${key.slice(1)}`]
  }
  return frameTargetContact.value?.[key]
}

function setFrameTargetValue(key, value) {
  if (frameTargetType.value === 'user') {
    settings[`user${key[0].toUpperCase()}${key.slice(1)}`] = value
    return
  }
  const target = frameTargetContact.value
  if (!target) return
  if (props.contact && target.id === props.contact.id) {
    props.contact[key] = value
    return
  }
  updateContact(target.id, { [key]: value })
}

const frameOffsetX = computed({
  get: () => Number(getFrameTargetValue('avatarFrameOffsetX')) || 0,
  set: (value) => setFrameTargetValue('avatarFrameOffsetX', Math.max(-80, Math.min(80, Math.round(Number(value) || 0)))),
})
const frameOffsetY = computed({
  get: () => Number(getFrameTargetValue('avatarFrameOffsetY')) || 0,
  set: (value) => setFrameTargetValue('avatarFrameOffsetY', Math.max(-80, Math.min(80, Math.round(Number(value) || 0)))),
})
const frameScale = computed({
  get: () => Number(getFrameTargetValue('avatarFrameScale')) || 1,
  set: (value) => setFrameTargetValue('avatarFrameScale', Math.max(0.5, Math.min(2, Number(value) || 1))),
})

function applyAvatarFramePreset(value) {
  const skin = avatarFrameChoices.value.find((item) => item.id === value)
  const image = skin?.image || ''
  const offsetX = image ? Number(skin.offsetX) || 0 : 0
  const offsetY = image ? Number(skin.offsetY) || 0 : 0
  const scale = image ? Math.max(0.5, Math.min(2, Number(skin.scale) || 1)) : 1
  if (frameTargetType.value === 'user') {
    settings.userAvatarFrameSkin = value
    settings.userAvatarFrame = image
    settings.userAvatarFrameOffsetX = offsetX
    settings.userAvatarFrameOffsetY = offsetY
    settings.userAvatarFrameScale = scale
  } else if (frameTargetContact.value) {
    const target = frameTargetContact.value
    const patch = {
      avatarFrameSkin: value,
      avatarFrame: image,
      avatarFrameOffsetX: offsetX,
      avatarFrameOffsetY: offsetY,
      avatarFrameScale: scale,
    }
    if (props.contact && target.id === props.contact.id) Object.assign(props.contact, patch)
    else updateContact(target.id, patch)
  }
}

const selectedPresetAvatarFrameSkin = computed({
  get: () => frameTargetType.value === 'user'
    ? settings.userAvatarFrameSkin
    : (frameTargetContact.value?.avatarFrameSkin || 'none'),
  set: (value) => applyAvatarFramePreset(value),
})
const selectedAvatarFrameCss = computed(() => {
  const skin = avatarFrameChoices.value.find((item) => item.id === selectedPresetAvatarFrameSkin.value)
  if (skin?.image) {
    return `上传图片预设：X ${Number(skin.offsetX) || 0}px · Y ${Number(skin.offsetY) || 0}px · 大小 ${(Number(skin.scale) || 1).toFixed(2)}×`
  }
  return resolveAvatarFrameSkinCss(skin)
})

function addCustomFrameSkin() {
  const name = customFrameName.value.trim()
  const css = customFrameCss.value.trim()
  if (!name || !css) {
    showNotice('请填写头像框名称和 CSS')
    return
  }
  const skin = { id: `frame-custom-${Date.now()}`, name: name.slice(0, 24), css }
  settings.customAvatarFrameSkins = [...(settings.customAvatarFrameSkins || []), skin]
  selectedPresetAvatarFrameSkin.value = skin.id
  customFrameName.value = ''
  customFrameCss.value = ''
  saveSettingsNow()
  showNotice('已添加并应用头像框皮肤')
}

function removeCustomFrameSkin(id) {
  settings.customAvatarFrameSkins = (settings.customAvatarFrameSkins || []).filter((skin) => skin.id !== id)
  if (settings.userAvatarFrameSkin === id) {
    settings.userAvatarFrameSkin = 'none'
    settings.userAvatarFrame = ''
    settings.userAvatarFrameOffsetX = 0
    settings.userAvatarFrameOffsetY = 0
    settings.userAvatarFrameScale = 1
  }
  for (const contact of chatState.contacts) {
    if (contact.avatarFrameSkin === id) {
      const patch = { avatarFrameSkin: 'none', avatarFrame: '', avatarFrameOffsetX: 0, avatarFrameOffsetY: 0, avatarFrameScale: 1 }
      if (props.contact && contact.id === props.contact.id) Object.assign(props.contact, patch)
      else updateContact(contact.id, patch)
    }
  }
  saveSettingsNow()
  showNotice('已删除头像框皮肤')
}

function saveCurrentFrameAsPreset() {
  const image = frameTargetImage.value
  const name = imageFramePresetName.value.trim()
  if (!image) {
    showNotice('请先上传头像框图片')
    return
  }
  if (!name) {
    showNotice('请先给当前头像框起名')
    return
  }
  const skin = {
    id: `frame-custom-${Date.now()}`,
    name: name.slice(0, 24),
    description: '上传图片生成的头像框预设',
    css: '',
    image,
    offsetX: frameOffsetX.value,
    offsetY: frameOffsetY.value,
    scale: frameScale.value,
  }
  settings.customAvatarFrameSkins = [...(settings.customAvatarFrameSkins || []), skin]
  selectedPresetAvatarFrameSkin.value = skin.id
  imageFramePresetName.value = ''
  saveSettingsNow()
  showNotice(`已保存头像框预设「${skin.name}」`)
}

async function pickThemeAvatarFrame(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  const result = await imageFileToOriginalDataUrl(file)
  if (!result) return
  setFrameTargetValue('avatarFrame', result)
  setFrameTargetValue('avatarFrameOffsetX', 0)
  setFrameTargetValue('avatarFrameOffsetY', 0)
  setFrameTargetValue('avatarFrameScale', 1)
  saveSettingsNow()
  showNotice(`已更新${frameTargetLabel.value}的头像框`)
}

function clearThemeAvatarFrame() {
  setFrameTargetValue('avatarFrame', '')
  saveSettingsNow()
  showNotice('已清除头像框')
}

function adjustThemeAvatarFrameScale(delta) {
  frameScale.value = frameScale.value + delta
}

function resetThemeAvatarFramePosition() {
  frameOffsetX.value = 0
  frameOffsetY.value = 0
  frameScale.value = 1
}

function saveSkinSettings() {
  saveSettingsNow()
  showNotice('外观设置已保存并立即生效')
}

function scrollTo(id) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
</script>

<template>
  <div class="theme-appearance-panel">
    <section class="tap-hero">
      <div>
        <span>APPEARANCE</span>
        <strong>外观工作台</strong>
        <p>气泡、头像框、转账卡、状态栏与全站颜色都在这里直接调整。</p>
      </div>
      <span class="tap-autosave">自动保存</span>
    </section>

    <nav class="tap-jumps" aria-label="外观快速定位">
      <button type="button" @click="scrollTo('tap-bubble')">气泡</button>
      <button type="button" @click="scrollTo('tap-frame')">头像框</button>
      <button type="button" @click="scrollTo('tap-transfer')">转账卡</button>
      <button type="button" @click="scrollTo('tap-status')">状态栏</button>
      <button type="button" @click="scrollTo('tap-colors')">全站颜色</button>
    </nav>

    <div class="tap-preview" aria-label="气泡实时预览">
      <div class="tap-preview-row is-me"><div class="bubble echoes-bubble-user">今天过得怎么样？</div></div>
      <div class="tap-preview-row is-other"><div class="bubble echoes-bubble-other">我在想你，刚看到消息。</div></div>
    </div>

    <label class="tap-source-toggle">
      <span>
        <strong>隐藏字卡出处标签</strong>
        <small>开启后，聊天气泡旁不再显示字卡分组、来源和拼词标签。</small>
      </span>
      <input
        type="checkbox"
        :checked="contact?.hideCardSourceLabels === true"
        :disabled="!contact"
        @change="contact && (contact.hideCardSourceLabels = $event.target.checked)"
      />
    </label>

    <section id="tap-bubble" class="tap-section">
      <div class="tap-section-head">
        <div><strong>气泡 CSS</strong><span>独立于网站主题，可自由搭配</span></div>

      </div>
      <div class="tap-choice-list">
        <article v-for="skin in bubbleSkinChoices" :key="skin.id" class="tap-choice" :class="{ active: settings.chatBubbleSkin === skin.id }">
          <label><input v-model="settings.chatBubbleSkin" type="radio" :value="skin.id" /><span><strong>{{ skin.name }}</strong><small>{{ skin.description || '' }}</small></span></label>
          <button v-if="skin.id.startsWith('bubble-custom-')" type="button" class="tap-delete" @click="removeCustomBubbleSkin(skin.id)">删除</button>
        </article>
      </div>
      <details class="tap-code-preview"><summary>查看当前气泡 CSS</summary><textarea readonly :value="selectedBubbleSkinCss || '（内置样式由皮肤模块提供）'"></textarea></details>
      <div class="tap-create">
        <input v-model="customBubbleName" type="text" maxlength="24" placeholder="新气泡皮肤名称" />
        <textarea v-model="customBubbleCss" rows="5" placeholder="粘贴自定义气泡 CSS，例如 .echoes-bubble-user { ... }"></textarea>
        <button type="button" @click="addCustomBubbleSkin">添加气泡皮肤</button>
      </div>
    </section>

    <section id="tap-frame" class="tap-section">
      <div class="tap-section-head"><div><strong>头像框预设与图片调整</strong><span>用户、当前联系人和其他联系人分别保存</span></div></div>
      <div class="tap-target-row">
        <button type="button" :class="{ active: frameTargetType === 'user' }" @click="frameTargetType = 'user'">用户</button>
        <button type="button" :class="{ active: frameTargetType === 'contact' }" @click="frameTargetType = 'contact'">联系人</button>
        <select v-if="frameTargetType === 'contact'" v-model="frameContactId">
          <option v-for="contact in chatState.contacts" :key="contact.id" :value="contact.id">{{ contactDisplayName(contact) }}</option>
        </select>
      </div>
      <p class="tap-hint">当前正在设置：{{ frameTargetLabel }}</p>
      <div class="tap-choice-list">
        <article v-for="skin in avatarFrameChoices" :key="skin.id" class="tap-choice" :class="{ active: selectedPresetAvatarFrameSkin === skin.id }">
          <label><input v-model="selectedPresetAvatarFrameSkin" type="radio" :value="skin.id" /><span><strong>{{ skin.name }}</strong><small>{{ skin.description || '' }}</small></span></label>
          <button v-if="skin.id.startsWith('frame-custom-')" type="button" class="tap-delete" @click="removeCustomFrameSkin(skin.id)">删除</button>
        </article>
      </div>
      <details class="tap-code-preview"><summary>查看当前头像框 CSS</summary><textarea readonly :value="selectedAvatarFrameCss || '（当前为无头像框）'"></textarea></details>
      <div class="tap-create">
        <input v-model="customFrameName" type="text" maxlength="24" placeholder="新头像框皮肤名称" />
        <textarea v-model="customFrameCss" rows="5" placeholder="粘贴自定义头像框 CSS，例如 .echoes-avatar-user::after { ... }"></textarea>
        <button type="button" @click="addCustomFrameSkin">添加头像框皮肤</button>
      </div>
      <div class="tap-frame-preview">
        <span class="tap-frame-avatar">
          <img v-if="frameAvatarImage" :src="frameAvatarImage" alt="头像预览" />
          <template v-else>{{ frameAvatarFallback }}</template>
          <img v-if="frameTargetImage" class="tap-frame-image" :src="frameTargetImage" :style="frameTargetStyle" alt="头像框预览" />
        </span>
        <div>
          <strong>{{ frameTargetLabel }} · {{ frameTargetImage ? '头像框预览' : '尚未上传头像框' }}</strong>
          <small>直接上传透明 PNG，不需要裁剪。</small>
          <div class="tap-actions">
            <label class="tap-upload">上传透明头像框<input type="file" accept="image/*" @change="pickThemeAvatarFrame" /></label>
            <button v-if="frameTargetImage" type="button" @click="clearThemeAvatarFrame">清除头像框</button>
          </div>
        </div>
      </div>
      <div class="tap-inline-row">
        <input v-model.trim="imageFramePresetName" type="text" maxlength="24" placeholder="给当前头像框预设起名" />
        <button type="button" :disabled="!frameTargetImage" @click="saveCurrentFrameAsPreset">保存为预设</button>
      </div>
      <div v-if="frameTargetImage" class="tap-adjust">
        <label><span>X 轴</span><input v-model.number="frameOffsetX" type="range" min="-80" max="80" step="1" /><b>{{ frameOffsetX }}px</b></label>
        <label><span>Y 轴</span><input v-model.number="frameOffsetY" type="range" min="-80" max="80" step="1" /><b>{{ frameOffsetY }}px</b></label>
        <label><span>大小</span><input v-model.number="frameScale" type="range" min="0.5" max="2" step="0.01" /><b>{{ frameScale.toFixed(2) }}×</b></label>
        <div class="tap-actions">
          <button type="button" @click="adjustThemeAvatarFrameScale(-0.05)">−</button>
          <button type="button" @click="adjustThemeAvatarFrameScale(0.05)">＋</button>
          <button type="button" @click="resetThemeAvatarFramePosition">重置位置</button>
        </div>
      </div>
    </section>

    <section id="tap-gift-version" class="tap-section">
      <div class="tap-section-head"><div><strong>礼物卡格式</strong><span>聊天里的礼物消息卡样式</span></div></div>
      <div class="tap-choice-list">
        <article class="tap-choice" :class="{ active: settings.giftCardVersion !== 'new' }">
          <label><input v-model="settings.giftCardVersion" type="radio" value="old" /><span><strong>旧版</strong><small>目前居中的礼物卡格式</small></span></label>
        </article>
        <article class="tap-choice" :class="{ active: settings.giftCardVersion === 'new' }">
          <label><input v-model="settings.giftCardVersion" type="radio" value="new" /><span><strong>新版</strong><small>礼物卡代码参考中的列表卡格式，点开可查看详情</small></span></label>
        </article>
      </div>
    </section>
    <section id="tap-transfer" class="tap-section">
      <div class="tap-section-head"><div><strong>转账卡与通话信息皮肤</strong><span>转账卡和语音/视频通话信息共用，独立于主题</span></div></div>
      <div class="tap-choice-list">
        <article v-for="skin in transferSkinChoices" :key="skin.id" class="tap-choice" :class="{ active: settings.transferCardSkin === skin.id }">
          <label><input v-model="settings.transferCardSkin" type="radio" :value="skin.id" /><span><strong>{{ skin.name }}</strong><small>{{ skin.description }}</small></span></label>
        </article>
      </div>
    </section>

    <section id="tap-status" class="tap-section">
      <div class="tap-section-head"><div><strong>状态栏皮肤</strong><span>拍一拍和已读不回提示使用</span></div></div>
      <div class="tap-choice-list">
        <article v-for="skin in STATUS_BUBBLE_SKIN_OPTIONS" :key="skin.id" class="tap-choice" :class="{ active: settings.statusBubbleSkin === skin.id }">
          <label><input v-model="settings.statusBubbleSkin" type="radio" :value="skin.id" /><span><strong>{{ skin.name }}</strong><small>{{ skin.description }}</small></span></label>
        </article>
      </div>
    </section>

    <section id="tap-colors" class="tap-section">
      <div class="tap-section-head"><div><strong>全站颜色</strong><span>文字、APP 图标和底部导航栏</span></div></div>
      <div class="tap-color-grid">
        <label><span>文字颜色</span><input v-model="settings.themeTextColor" type="color" /><button type="button" @click="settings.themeTextColor = ''">恢复</button></label>
        <label><span>APP 图标颜色</span><input v-model="settings.themeAppIconColor" type="color" /><button type="button" @click="settings.themeAppIconColor = ''">恢复</button></label>
        <label><span>底部导航栏颜色</span><input v-model="settings.themeDockColor" type="color" /><button type="button" @click="settings.themeDockColor = ''">恢复</button></label>
      </div>
    </section>

    <div v-if="notice" class="tap-notice">{{ notice }}</div>
  </div>
</template>

<style scoped>
.theme-appearance-panel{display:flex;flex-direction:column;gap:9px}
.tap-hero,.tap-preview,.tap-section{padding:13px;border:1px solid var(--theme-border-soft);border-radius:15px;background:var(--theme-surface);display:flex;flex-direction:column;gap:8px}
.tap-hero{flex-direction:row;align-items:center;justify-content:space-between;gap:12px}
.tap-hero>div{display:flex;flex-direction:column;gap:2px;min-width:0}.tap-hero span{color:var(--theme-muted);font-size:8px;letter-spacing:.16em}.tap-hero strong,.tap-section-head strong{color:var(--theme-text-strong);font-size:12px}.tap-hero p{margin:0;color:var(--theme-muted);font-size:9px;line-height:1.55}.tap-autosave{color:var(--theme-muted);font-size:8px;letter-spacing:.05em;white-space:nowrap}
.tap-section-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}.tap-section-head>div{display:flex;flex-direction:column;gap:2px}.tap-section-head span{color:var(--theme-muted);font-size:9px;line-height:1.45}
.tap-hero button,.tap-section-head button,.tap-create button,.tap-actions button,.tap-inline-row button,.tap-color-grid button{min-height:30px;padding:0 10px;border:1px solid var(--theme-border-soft);border-radius:8px;background:var(--theme-soft);color:var(--theme-primary);font:inherit;font-size:8.5px;font-weight:750;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
.tap-jumps{display:flex;gap:5px;overflow:auto;padding-bottom:2px}.tap-jumps button{flex:none;min-height:30px;padding:0 10px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-soft);color:var(--theme-muted);font:inherit;font-size:9px;cursor:pointer}
.tap-preview{background:var(--theme-bg)}.tap-preview-row{display:flex}.tap-preview-row.is-me{justify-content:flex-end}.tap-preview .bubble{max-width:78%;padding:8px 11px;border-radius:16px;font-size:10px;line-height:1.5;background:var(--theme-soft);color:var(--theme-text)}.tap-preview .echoes-bubble-user{background:var(--theme-primary);color:var(--theme-inverse)}
.tap-choice-list{display:flex;flex-direction:column;gap:6px}.tap-choice{display:flex;align-items:center;gap:7px;padding:8px 9px;border:1px solid var(--theme-border-soft);border-radius:9px;background:var(--theme-soft)}.tap-choice.active{border-color:var(--theme-primary);box-shadow:inset 0 0 0 1px var(--theme-primary)}.tap-choice label{flex:1;min-width:0;display:flex;align-items:flex-start;gap:7px;cursor:pointer}.tap-choice input{accent-color:var(--theme-primary);margin-top:2px}.tap-choice label>span{display:flex;flex-direction:column;gap:2px;min-width:0}.tap-choice strong{color:var(--theme-text);font-size:9.5px}.tap-choice small{color:var(--theme-muted);font-size:8.5px;line-height:1.4}.tap-delete{border-color:rgba(200,90,90,.28)!important;background:rgba(200,90,90,.08)!important;color:#b34d4d!important}
.tap-code-preview summary{cursor:pointer;color:var(--theme-primary);font-size:8.5px}.tap-code-preview textarea,.tap-create textarea{width:100%;box-sizing:border-box;padding:8px;border:1px solid var(--theme-border-soft);border-radius:8px;background:var(--theme-soft);color:var(--theme-muted);font:9px/1.5 ui-monospace,monospace;resize:vertical}.tap-code-preview textarea{min-height:90px;margin-top:6px}
.tap-create{display:flex;flex-direction:column;gap:6px}.tap-create input,.tap-inline-row input,.tap-target-row select{box-sizing:border-box;min-height:32px;padding:6px 8px;border:1px solid var(--theme-border-soft);border-radius:8px;background:var(--theme-soft);color:var(--theme-text);font:inherit;font-size:9.5px}.tap-create button{align-self:flex-start}
.tap-target-row{display:flex;align-items:center;gap:5px;flex-wrap:wrap}.tap-target-row button{min-height:30px;padding:0 10px;border:1px solid var(--theme-border-soft);border-radius:999px;background:var(--theme-soft);color:var(--theme-muted);font:inherit;font-size:8.5px;cursor:pointer}.tap-target-row button.active{border-color:var(--theme-primary);background:var(--theme-primary);color:var(--theme-inverse)}.tap-hint{margin:0;color:var(--theme-muted);font-size:9px;line-height:1.5}
.tap-frame-preview{display:flex;align-items:center;gap:12px;padding:10px;border:1px solid var(--theme-border-soft);border-radius:10px;background:var(--theme-soft)}.tap-frame-avatar{position:relative;flex:none;width:64px;height:64px;border-radius:50%;display:grid;place-items:center;background:var(--theme-surface);color:var(--theme-text);font-size:18px;font-weight:800}.tap-frame-avatar>img:first-child{width:100%;height:100%;object-fit:cover;border-radius:50%}.tap-frame-image{position:absolute;left:50%;top:50%;width:120%;height:120%;object-fit:contain;transform:translate(-50%,-50%);pointer-events:none}.tap-frame-preview>div{min-width:0;display:flex;flex-direction:column;gap:3px}.tap-frame-preview strong{color:var(--theme-text-strong);font-size:9.5px}.tap-frame-preview small{color:var(--theme-muted);font-size:8.5px;line-height:1.45}.tap-actions{display:flex;align-items:center;flex-wrap:wrap;gap:7px;margin-top:4px}.tap-upload{min-height:30px;padding:0 10px;border:1px solid var(--theme-border-soft);border-radius:8px;background:var(--theme-soft);color:var(--theme-primary);font:inherit;font-size:8.5px;font-weight:750;display:inline-flex;align-items:center;cursor:pointer}.tap-upload input{display:none}
.tap-inline-row{display:flex;gap:6px}.tap-inline-row input{flex:1;min-width:0}.tap-inline-row button{padding:0 10px}.tap-inline-row button:disabled{opacity:.45;cursor:default}
.tap-adjust{display:flex;flex-direction:column;gap:7px;padding:10px;border:1px solid var(--theme-border-soft);border-radius:10px;background:var(--theme-soft)}.tap-adjust label{display:grid;grid-template-columns:40px minmax(0,1fr) 46px;align-items:center;gap:7px;color:var(--theme-muted);font-size:9px}.tap-adjust input[type=range]{width:100%;height:22px;margin:0;padding:0;border:0;background:transparent;accent-color:var(--theme-primary)}.tap-adjust b{text-align:right;color:var(--theme-text);font-size:9px}
.tap-color-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.tap-color-grid label{display:flex;flex-direction:column;gap:5px;padding:9px;border:1px solid var(--theme-border-soft);border-radius:9px;background:var(--theme-soft);color:var(--theme-muted);font-size:9px}.tap-color-grid input[type=color]{width:100%;height:30px;padding:2px;border:1px solid var(--theme-border-soft);border-radius:8px;background:var(--theme-surface)}.tap-color-grid button{align-self:flex-start;min-height:28px}
.tap-source-toggle{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;border:1px solid var(--theme-border-soft);border-radius:10px;background:var(--theme-soft);cursor:pointer}.tap-source-toggle>span{display:flex;flex-direction:column;gap:3px;min-width:0}.tap-source-toggle strong{color:var(--theme-text);font-size:9.5px}.tap-source-toggle small{color:var(--theme-muted);font-size:8.5px;line-height:1.45}.tap-source-toggle input{flex:none;accent-color:var(--theme-primary)}
.tap-notice{position:sticky;bottom:4px;align-self:center;padding:6px 11px;border-radius:999px;background:var(--theme-primary);color:var(--theme-inverse);font-size:9px;font-weight:750;box-shadow:0 8px 22px rgba(var(--theme-overlay-rgb),.18)}
@media(max-width:520px){.tap-color-grid{grid-template-columns:1fr}.tap-hero{align-items:flex-start;flex-direction:column}.tap-hero button{align-self:stretch}}
</style>
