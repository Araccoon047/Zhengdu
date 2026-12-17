<script setup>
import { onUnmounted, ref, watch } from 'vue'
import { isMomentVideoRef, loadMomentVideoBlob } from '../moment-video-store'

const props = defineProps({
  source: { type: String, default: '' },
  poster: { type: String, default: '' },
  controls: { type: Boolean, default: true },
  muted: { type: Boolean, default: false },
})

const videoUrl = ref('')
let objectUrl = ''
let loadToken = 0

async function loadSource() {
  const token = ++loadToken
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl)
    objectUrl = ''
  }
  videoUrl.value = ''
  const source = String(props.source || '')
  if (!source) return
  if (!isMomentVideoRef(source)) {
    videoUrl.value = source
    return
  }
  try {
    const blob = await loadMomentVideoBlob(source)
    if (token !== loadToken || !blob) return
    objectUrl = URL.createObjectURL(blob)
    videoUrl.value = objectUrl
  } catch {
    videoUrl.value = ''
  }
}

watch(() => props.source, loadSource, { immediate: true })
onUnmounted(() => {
  loadToken += 1
  if (objectUrl) URL.revokeObjectURL(objectUrl)
})
</script>

<template>
  <video
    class="moment-video-player"
    :src="videoUrl || undefined"
    :poster="poster || undefined"
    :controls="controls"
    :muted="muted"
    playsinline
    preload="metadata"
  ></video>
</template>

<style scoped>
.moment-video-player{width:100%;height:100%;display:block;object-fit:cover;background:#000;border-radius:inherit}
</style>