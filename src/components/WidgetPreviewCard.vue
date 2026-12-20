<script setup>
import { computed } from 'vue'
import ExtraWidgetCard from './ExtraWidgetCard.vue'
import GenericWidgetCard from './GenericWidgetCard.vue'
import MusicWidgetCard from './MusicWidgetCard.vue'
import PhotoCarouselCard from './PhotoCarouselCard.vue'
import WishWidgetCard from './WishWidgetCard.vue'
import { homeSession } from '../link-status'
import { backgroundLayerStyle } from '../background-style'
import { primaryContact } from '../chat'
import { settings } from '../settings'
import { worldSenseClock } from '../world-sense-engine'
import { EXTRA_WIDGET_IDS, widgetConfig, widgetRadius, widgetSize } from '../widgets-store'
import { getMemorialById, memorialStats } from '../anniversary-store'

const props = defineProps({
  id: { type: String, required: true },
  editing: { type: Boolean, default: false },
  fit: { type: Boolean, default: false },
})

const previewRatio = computed(() => {
  const size = widgetSize(props.id)
  return `${size.w} / ${size.h}`
})

const hearts = computed(() => homeSession.hearts)
const current = computed(() => new Date())
const myTime = computed(() => `${String(current.value.getHours()).padStart(2, '0')}:${String(current.value.getMinutes()).padStart(2, '0')}`)
const taTime = computed(() => {
  const clock = worldSenseClock(primaryContact()?.id)
  return clock?.timeOn === false ? '--:--' : (clock?.hm || '--:--')
})
const timeCardBackgroundStyle = computed(() => backgroundLayerStyle(
  settings.timeCardBackground,
  Number(settings.timeCardBackgroundOpacity ?? 100)
))
const anniversaryRecord = computed(() => getMemorialById(widgetConfig('anniversary-card').memorialId || 'main'))
const anniversaryPreviewStats = computed(() => memorialStats(anniversaryRecord.value, current.value))
const anniversaryPreviewTitle = computed(() => {
  const record = anniversaryRecord.value
  if (record?.isMain) return settings.anniversaryTitle || record.name || '我们在一起已经'
  return record?.name || '纪念日'
})
const daysTogether = computed(() => anniversaryPreviewStats.value.days == null ? 0 : anniversaryPreviewStats.value.days)
const genericPreview = computed(() => !EXTRA_WIDGET_IDS.has(props.id) && !['anniversary-card','time-card','link-card','ta-today-card','music-widget','wish-widget','photo-carousel-card'].includes(props.id))
</script>

<template>
  <div class="widget-preview-card" :class="[`preview-${id}`, { 'fit-native': fit }]" :style="{ '--widget-radius': `${widgetRadius(id)}px`, '--preview-ratio': previewRatio }">
    <ExtraWidgetCard v-if="EXTRA_WIDGET_IDS.has(id)" :id="id" :editing="editing" />
    <MusicWidgetCard v-else-if="id === 'music-widget'" :editing="editing" />
    <WishWidgetCard v-else-if="id === 'wish-widget'" :editing="editing" />
    <PhotoCarouselCard v-else-if="id === 'photo-carousel-card'" />
    <GenericWidgetCard v-else-if="genericPreview" :id="id" :editing="editing" />
    <section v-else-if="id === 'anniversary-card'" class="preview-anniversary" :style="{ background: settings.anniversaryCardColor || 'var(--theme-surface)', color: settings.anniversaryCardTextColor || 'var(--theme-text)' }">
      <span class="preview-anniversary-avatars">
        <i><img v-if="settings.anniversaryAvatarA" :src="settings.anniversaryAvatarA" alt="" /><template v-else>一</template></i>
        <i><img v-if="settings.anniversaryAvatarB" :src="settings.anniversaryAvatarB" alt="" /><template v-else>二</template></i>
      </span>
      <strong>{{ anniversaryPreviewTitle }}</strong>
      <b>{{ daysTogether }}<small>天</small></b>
    </section>
    <section v-else-if="id === 'time-card'" class="preview-time" :style="{ background: settings.timeCardColor || 'var(--theme-surface)', color: settings.timeCardTextColor || 'var(--theme-text)' }">
      <span v-if="settings.timeCardBackground" class="preview-time-bg" :style="timeCardBackgroundStyle" aria-hidden="true"></span>
      <span><small>他的时间</small><b>{{ taTime }}</b></span><i></i><span><small>我的时间</small><b>{{ myTime }}</b></span>
    </section>
    <section v-else-if="id === 'link-card'" class="preview-link" :style="{ background: settings.linkStatusCardColor || 'var(--theme-surface)', color: settings.linkStatusCardTextColor || 'var(--theme-text)' }">
      <small>链接状态</small><b><i v-for="n in 5" :key="n" :class="{ lit: n <= hearts }">♥</i></b>
    </section>
    <section v-else-if="id === 'ta-today-card'" class="preview-ta-today" :style="{ background: settings.taTodayCardColor || 'var(--theme-surface)', color: settings.taTodayCardTextColor || 'var(--theme-text)' }">
      <small>今天 TA 想对你说</small><b>今天也想和你分享一点小事。</b><b>忙完记得休息一会儿。</b>
    </section>
  </div>
</template>

<style scoped>
.widget-preview-card{width:100%;height:100%;min-width:0;min-height:0;overflow:hidden;border-radius:var(--widget-radius,20px)}.widget-preview-card.fit-native{width:auto;height:100%;max-width:100%;margin:0 auto;aspect-ratio:var(--preview-ratio,2 / 2)}.widget-preview-card>*{width:100%;height:100%}.preview-anniversary,.preview-time,.preview-link,.preview-ta-today{box-sizing:border-box;display:flex;border-radius:20px;overflow:hidden}.preview-anniversary{align-items:center;justify-content:center;flex-direction:column;gap:6px;padding:10px;text-align:center}.preview-anniversary-avatars{display:flex;gap:12px}.preview-anniversary-avatars i{width:42px;height:42px;display:grid;place-items:center;border-radius:50%;overflow:hidden;background:var(--theme-soft);color:var(--theme-primary);font-style:normal;font-weight:800}.preview-anniversary-avatars img{width:100%;height:100%;object-fit:cover}.preview-anniversary>strong{font-size:10px;opacity:.75}.preview-anniversary>b{font-size:26px;line-height:1;font-weight:400}.preview-anniversary>b small{font-size:9px;margin-left:3px}.preview-time{position:relative;align-items:center;justify-content:center;gap:12px;padding:10px}.preview-time-bg{position:absolute;inset:0;background-size:cover;background-position:center;background-repeat:no-repeat;pointer-events:none}.preview-time>span:not(.preview-time-bg),.preview-time>i{position:relative;z-index:1}.preview-time>span{display:flex;flex-direction:column;gap:4px;text-align:center}.preview-time small,.preview-link small,.preview-ta-today small{font-size:8px;opacity:.62}.preview-time b{font-size:18px;font-weight:500}.preview-time>i{width:1px;align-self:stretch;background:currentColor;opacity:.12}.preview-link{flex-direction:column;justify-content:center;gap:5px;padding:10px}.preview-link b{display:flex;gap:4px;font-size:17px;font-weight:400}.preview-link b i{font-style:normal;opacity:.18}.preview-link b i.lit{opacity:.82}.preview-ta-today{flex-direction:column;justify-content:center;gap:6px;padding:11px}.preview-ta-today b{font-size:10px;line-height:1.55;font-weight:600}
</style>