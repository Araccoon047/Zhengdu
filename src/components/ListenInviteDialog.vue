<script setup>
import { computed } from 'vue'
import { musicState, answerMusicInvite, cancelListenInvite, contactMusicName } from '../music-player'

const waitingInvite = computed(() => {
  const list = Array.isArray(musicState.invites) ? musicState.invites : []
  return list
    .filter((invite) => invite && invite.status === 'waiting')
    .sort((a, b) => Number(b.ts || 0) - Number(a.ts || 0))[0] || null
})
const isOutgoing = computed(() => waitingInvite.value?.direction === 'outgoing')
const contactName = computed(() => contactMusicName(waitingInvite.value?.cid || ''))
const trackLabel = computed(() => {
  const invite = waitingInvite.value
  if (!invite) return ''
  if (invite.trackName) return `《${invite.trackName}》`
  return '随机播放一首歌'
})

function answer(kind) {
  const invite = waitingInvite.value
  if (invite && !isOutgoing.value) answerMusicInvite(invite.id, kind)
}

function cancel() {
  const invite = waitingInvite.value
  if (!invite) return
  if (isOutgoing.value) cancelListenInvite(invite.id)
  else answerMusicInvite(invite.id, 'later')
}
</script>

<template>
  <teleport to="body">
    <transition name="listen-dialog-fade">
      <div v-if="waitingInvite" class="listen-dialog-layer">
        <section class="listen-dialog-card" role="dialog" aria-modal="true" aria-label="一起听歌邀请">
          <header class="listen-dialog-head">
            <div>
              <span>{{ isOutgoing ? 'TOGETHER LISTEN' : 'MUSIC INVITE' }}</span>
              <strong>一起听歌</strong>
            </div>
            <button type="button" aria-label="关闭" @click="cancel">×</button>
          </header>

          <template v-if="isOutgoing">
            <div class="listen-dialog-orb" aria-hidden="true">♪</div>
            <h3>等待对方接受邀请</h3>
            <p>已向 <b>{{ contactName }}</b> 发出一起听歌邀请，对方接受后会随机播放一首音乐并打开音乐 APP。</p>
            <div class="listen-wait-dots" aria-hidden="true"><i></i><i></i><i></i></div>
            <button class="listen-dialog-primary" type="button" @click="cancel">取消邀请</button>
          </template>

          <template v-else>
            <div class="listen-dialog-orb" aria-hidden="true">♪</div>
            <h3>{{ contactName }} 想和你一起听歌</h3>
            <p>{{ trackLabel }} · 同意后会随机播放一首音乐，不会跳转音乐 APP。</p>
            <div class="listen-dialog-actions">
              <button class="listen-dialog-primary" type="button" @click="answer('accepted')">同意</button>
              <button type="button" @click="answer('later')">等会儿</button>
              <button type="button" @click="answer('declined')">拒绝</button>
            </div>
          </template>
        </section>
      </div>
    </transition>
  </teleport>
</template>

<style scoped>
.listen-dialog-layer{position:fixed;inset:0;z-index:440;display:grid;place-items:center;padding:18px;background:rgba(var(--theme-overlay-rgb),.38);backdrop-filter:blur(7px)}
.listen-dialog-card{width:min(360px,100%);box-sizing:border-box;padding:16px;border:1px solid var(--theme-border-soft);border-radius:18px;background:var(--theme-surface);color:var(--theme-text);box-shadow:0 24px 58px rgba(var(--theme-overlay-rgb),.28);text-align:center;display:flex;flex-direction:column;align-items:center;gap:9px}
.listen-dialog-head{width:100%;display:flex;align-items:flex-start;justify-content:space-between;gap:10px;text-align:left}.listen-dialog-head>div{display:flex;flex-direction:column;gap:2px}.listen-dialog-head span{color:var(--theme-muted);font-size:8px;letter-spacing:.16em}.listen-dialog-head strong{color:var(--theme-text-strong);font-size:14px}.listen-dialog-head button{width:30px;height:30px;padding:0;border:0;border-radius:0;background:transparent;color:var(--theme-muted);font-size:20px;cursor:pointer}
.listen-dialog-orb{width:58px;height:58px;display:grid;place-items:center;border-radius:50%;background:var(--theme-soft);color:var(--theme-primary);font-size:27px}.listen-dialog-card h3{margin:2px 0 0;color:var(--theme-text-strong);font-size:15px}.listen-dialog-card p{margin:0;color:var(--theme-muted);font-size:10px;line-height:1.65}.listen-dialog-card p b{color:var(--theme-primary)}
.listen-wait-dots{display:flex;gap:5px;padding:3px 0}.listen-wait-dots i{width:6px;height:6px;border-radius:50%;background:var(--theme-primary);animation:listen-dot 1.1s ease-in-out infinite}.listen-wait-dots i:nth-child(2){animation-delay:.15s}.listen-wait-dots i:nth-child(3){animation-delay:.3s}@keyframes listen-dot{0%,70%,100%{opacity:.3;transform:scale(.8)}35%{opacity:1;transform:scale(1)}}
.listen-dialog-primary,.listen-dialog-actions button{min-height:36px;padding:0 16px;border:1px solid var(--theme-border-soft);border-radius:10px;background:var(--theme-soft);color:var(--theme-text);font:inherit;font-size:10px;font-weight:750;cursor:pointer}.listen-dialog-primary{border-color:var(--theme-primary);background:var(--theme-primary);color:var(--theme-inverse)}.listen-dialog-actions{width:100%;display:grid;grid-template-columns:1.2fr 1fr 1fr;gap:7px;margin-top:4px}.listen-dialog-actions button{width:100%;padding:0 8px}
.listen-dialog-fade-enter-active,.listen-dialog-fade-leave-active{transition:opacity .18s ease}.listen-dialog-fade-enter-from,.listen-dialog-fade-leave-to{opacity:0}
</style>
