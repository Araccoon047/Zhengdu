<script setup>
import { computed, ref } from 'vue'
import {
  STICKY_PAPERS,
  addStickyNote,
  removeStickyNote,
  sortedStickyNotes,
  toggleStickyPin,
  updateStickyNote,
} from '../sticky-store'

const editorOpen = ref(false)
const editingId = ref('')
const draft = ref(emptyDraft())

const notes = computed(() => sortedStickyNotes.value)
const latest = computed(() => notes.value[0] || null)

function emptyDraft() {
  return { text: '', tag: 'daily', color: STICKY_PAPERS[0].color, pinned: false }
}

function openEditor(note = null) {
  editingId.value = note?.id || ''
  draft.value = note
    ? { text: note.text, tag: note.tag || 'daily', color: note.color, pinned: Boolean(note.pinned) }
    : emptyDraft()
  editorOpen.value = true
}

function closeEditor() {
  editorOpen.value = false
  editingId.value = ''
}

function saveNote() {
  const text = String(draft.value.text || '').trim()
  if (!text) return
  const payload = {
    text,
    tag: String(draft.value.tag || '').trim() || 'daily',
    color: draft.value.color,
    pinned: Boolean(draft.value.pinned),
  }
  if (editingId.value) updateStickyNote(editingId.value, payload)
  else addStickyNote(payload)
  closeEditor()
}

function deleteNote(note) {
  if (!note) return
  removeStickyNote(note.id)
  if (editingId.value === note.id) closeEditor()
}

function deleteEditing() {
  const note = notes.value.find((item) => item.id === editingId.value)
  deleteNote(note)
}

function pickPaper(color) {
  draft.value.color = color
}

function timeLabel(timestamp) {
  const date = new Date(Number(timestamp) || Date.now())
  const pad = (value) => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}
</script>

<template>
  <section class="sticky-app">
    <header class="sticky-head">
      <div>
        <span class="sticky-kicker">STICKY NOTES</span>
        <h1>便签</h1>
        <p>写在这里的话，会出现在主页的日常便条上。</p>
      </div>
      <button type="button" class="sticky-new" @click="openEditor()">＋ 新建</button>
    </header>

    <div class="sticky-toolbar">
      <span>{{ notes.length }} 张便签</span>
      <span v-if="latest">最近更新 {{ timeLabel(latest.updatedAt) }}</span>
      <span v-else>还没有写过</span>
    </div>

    <div v-if="notes.length" class="sticky-list">
      <article
        v-for="note in notes"
        :key="note.id"
        class="sticky-note"
        :style="{ '--note-paper': note.color }"
        @click="openEditor(note)"
      >
        <span class="sticky-tape" aria-hidden="true"></span>
        <header class="sticky-note-head">
          <span class="sticky-tag">{{ note.tag || 'daily' }}</span>
          <span class="sticky-time">{{ timeLabel(note.updatedAt) }}</span>
        </header>
        <p class="sticky-text">{{ note.text }}</p>
        <footer class="sticky-note-foot">
          <button type="button" :class="{ on: note.pinned }" @click.stop="toggleStickyPin(note.id)">{{ note.pinned ? '已置顶' : '置顶' }}</button>
          <span>
            <button type="button" @click.stop="openEditor(note)">编辑</button>
            <button type="button" @click.stop="deleteNote(note)">删除</button>
          </span>
        </footer>
      </article>
    </div>

    <div v-else class="sticky-empty">
      <span class="sticky-empty-mark">✎</span>
      <strong>还没有便签</strong>
      <p>写第一句想说的话，它会出现在日常便条小组件里。</p>
      <button type="button" @click="openEditor()">写一张</button>
    </div>

    <transition name="sticky-sheet">
      <div v-if="editorOpen" class="sticky-sheet-layer" @click.self="closeEditor">
        <div class="sticky-sheet" :style="{ '--note-paper': draft.color }">
          <header class="sticky-sheet-head">
            <div>
              <span>NOTE</span>
              <strong>{{ editingId ? '编辑便签' : '新便签' }}</strong>
            </div>
            <button type="button" aria-label="关闭" @click="closeEditor">×</button>
          </header>
          <textarea
            v-model="draft.text"
            class="sticky-input"
            maxlength="200"
            rows="6"
            placeholder="今天也想和你说…"
          ></textarea>
          <div class="sticky-row">
            <span>标签</span>
            <input v-model="draft.tag" type="text" maxlength="12" placeholder="daily" />
          </div>
          <div class="sticky-row">
            <span>纸色</span>
            <span class="sticky-papers">
              <button
                v-for="paper in STICKY_PAPERS"
                :key="paper.id"
                type="button"
                class="sticky-paper"
                :class="{ on: draft.color === paper.color }"
                :style="{ background: paper.color }"
                :aria-label="paper.id"
                @click="pickPaper(paper.color)"
              ></button>
            </span>
          </div>
          <label class="sticky-row sticky-pin">
            <span>置顶</span>
            <input v-model="draft.pinned" type="checkbox" />
          </label>
          <p class="sticky-hint">保存后会同步到主页的日常便条，最近两张会显示在大号和小号便条里。</p>
          <footer class="sticky-sheet-foot">
            <button v-if="editingId" type="button" class="danger" @click="deleteEditing">删除</button>
            <button type="button" class="primary" :disabled="!String(draft.text || '').trim()" @click="saveNote">保存</button>
          </footer>
        </div>
      </div>
    </transition>
  </section>
</template>

<style scoped>
.sticky-app{display:flex;flex-direction:column;gap:14px;padding:22px 18px 32px;min-height:100%}
.sticky-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.sticky-kicker{display:block;font-size:9px;letter-spacing:.34em;color:var(--theme-muted);opacity:.72}
.sticky-head h1{margin:6px 0 4px;font-size:26px;font-weight:500;letter-spacing:.02em}
.sticky-head p{margin:0;font-size:11px;line-height:1.6;color:var(--theme-muted)}
.sticky-new{flex:none;margin-top:2px;padding:8px 14px;border:1px solid color-mix(in srgb,var(--theme-text) 14%,transparent);border-radius:999px;background:transparent;color:var(--theme-text);font-size:11px;letter-spacing:.06em;cursor:pointer}
.sticky-new:active{transform:scale(.97)}
.sticky-toolbar{display:flex;align-items:center;justify-content:space-between;gap:10px;padding-bottom:10px;border-bottom:1px solid color-mix(in srgb,var(--theme-text) 7%,transparent);font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:var(--theme-muted)}
.sticky-list{display:flex;flex-direction:column;gap:12px}
.sticky-note{position:relative;display:flex;flex-direction:column;gap:10px;padding:18px 16px 14px;border-radius:16px;background:var(--note-paper,#fffdf5);border:1px solid color-mix(in srgb,var(--theme-text) 8%,transparent);box-shadow:0 14px 30px -26px rgba(48,42,36,.55);cursor:pointer;transition:transform .18s ease,box-shadow .18s ease}
.sticky-note:hover{transform:translateY(-1px);box-shadow:0 18px 34px -26px rgba(48,42,36,.6)}
.sticky-tape{position:absolute;left:48%;top:-7px;width:46px;height:14px;border-radius:2px;background:rgba(255,255,255,.62);box-shadow:0 1px 2px rgba(60,52,44,.08);transform:translateX(-50%) rotate(-1.4deg)}
.sticky-note-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.sticky-tag{font-size:9px;letter-spacing:.22em;text-transform:uppercase;color:var(--theme-muted)}
.sticky-time{font-family:Georgia,'Times New Roman',serif;font-size:10px;font-style:italic;color:var(--theme-muted);opacity:.8}
.sticky-text{margin:0;font-size:13px;line-height:1.8;color:var(--theme-text);white-space:pre-wrap;word-break:break-word}
.sticky-note-foot{display:flex;align-items:center;justify-content:space-between;font-size:10px;color:var(--theme-muted)}
.sticky-note-foot button{padding:0;border:0;background:none;color:inherit;font-size:10px;letter-spacing:.08em;cursor:pointer}
.sticky-note-foot span{display:flex;gap:12px}
.sticky-note-foot button.on{color:var(--theme-primary)}
.sticky-empty{display:flex;flex-direction:column;align-items:center;gap:10px;padding:52px 18px;border:1px dashed color-mix(in srgb,var(--theme-text) 12%,transparent);border-radius:18px;text-align:center}
.sticky-empty-mark{font-size:22px;color:var(--theme-muted)}
.sticky-empty strong{font-size:14px;font-weight:500}
.sticky-empty p{margin:0;max-width:220px;font-size:11px;line-height:1.7;color:var(--theme-muted)}
.sticky-empty button{padding:8px 18px;border:1px solid color-mix(in srgb,var(--theme-text) 14%,transparent);border-radius:999px;background:transparent;color:var(--theme-text);font-size:11px;cursor:pointer}
.sticky-sheet-layer{position:fixed;inset:0;z-index:60;display:flex;align-items:flex-end;justify-content:center;background:rgba(30,26,22,.32);backdrop-filter:blur(3px)}
.sticky-sheet{width:min(430px,100%);max-height:86dvh;overflow-y:auto;display:flex;flex-direction:column;gap:12px;padding:18px 18px 20px;border-radius:22px 22px 0 0;background:var(--note-paper,#fffdf5);box-shadow:0 -18px 44px -28px rgba(40,34,28,.6)}
.sticky-sheet-head{display:flex;align-items:flex-start;justify-content:space-between}
.sticky-sheet-head span{display:block;font-size:8px;letter-spacing:.32em;color:var(--theme-muted)}
.sticky-sheet-head strong{display:block;margin-top:3px;font-size:16px;font-weight:500}
.sticky-sheet-head button{width:28px;height:28px;border:0;background:none;color:var(--theme-muted);font-size:18px;cursor:pointer}
.sticky-input{width:100%;box-sizing:border-box;min-height:132px;padding:14px;border:1px solid color-mix(in srgb,var(--theme-text) 10%,transparent);border-radius:12px;background:rgba(255,255,255,.66);color:var(--theme-text);font-family:inherit;font-size:13px;line-height:1.8;resize:vertical}
.sticky-input:focus{outline:none;border-color:color-mix(in srgb,var(--theme-text) 26%,transparent)}
.sticky-row{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:11px;color:var(--theme-muted)}
.sticky-row input[type="text"]{flex:1;max-width:170px;padding:7px 10px;border:1px solid color-mix(in srgb,var(--theme-text) 10%,transparent);border-radius:9px;background:rgba(255,255,255,.7);color:var(--theme-text);font-size:11px;text-align:right}
.sticky-papers{display:flex;gap:8px}
.sticky-paper{width:22px;height:22px;border-radius:50%;border:1px solid color-mix(in srgb,var(--theme-text) 12%,transparent);cursor:pointer;transition:transform .15s ease}
.sticky-paper.on{box-shadow:0 0 0 2px var(--theme-primary);transform:scale(1.04)}
.sticky-pin{justify-content:space-between}
.sticky-pin input{width:16px;height:16px}
.sticky-hint{margin:0;font-size:10px;line-height:1.7;color:var(--theme-muted);opacity:.85}
.sticky-sheet-foot{display:flex;align-items:center;justify-content:flex-end;gap:10px}
.sticky-sheet-foot button{padding:9px 18px;border-radius:999px;border:1px solid color-mix(in srgb,var(--theme-text) 14%,transparent);background:transparent;color:var(--theme-text);font-size:11px;cursor:pointer}
.sticky-sheet-foot button.primary{background:var(--theme-text);border-color:var(--theme-text);color:var(--theme-surface)}
.sticky-sheet-foot button.danger{margin-right:auto;color:#b4553f;border-color:rgba(180,85,63,.32)}
.sticky-sheet-foot button:disabled{opacity:.4;cursor:not-allowed}
.sticky-sheet-enter-active,.sticky-sheet-leave-active{transition:opacity .18s ease}
.sticky-sheet-enter-from,.sticky-sheet-leave-to{opacity:0}

/* 与争渡其他 APP 统一的表面、边框和按钮风格 */
.sticky-app{padding:16px 14px 100px;gap:12px}
.sticky-head{padding:14px;border:1px solid var(--theme-border-soft);border-radius:18px;background:var(--theme-surface);box-shadow:0 8px 24px rgba(var(--theme-overlay-rgb),.06)}
.sticky-kicker{color:var(--theme-primary);opacity:.92}
.sticky-head h1{margin:5px 0 3px;color:var(--theme-text-strong);font-size:24px;font-weight:750}
.sticky-head p{color:var(--theme-muted);font-size:10px}
.sticky-new{min-height:36px;margin-top:0;padding:0 13px;border-color:var(--theme-primary);background:var(--theme-primary);color:var(--theme-inverse);font-weight:750;border-radius:10px}
.sticky-toolbar{padding:9px 11px;border:1px solid var(--theme-border-soft);border-radius:12px;background:var(--theme-soft);color:var(--theme-muted);letter-spacing:.04em;text-transform:none}
.sticky-list{gap:10px}
.sticky-note{border-color:var(--theme-border-soft);border-radius:14px;box-shadow:0 8px 22px rgba(var(--theme-overlay-rgb),.06);transition:transform .16s ease,box-shadow .16s ease}
.sticky-note:hover{transform:translateY(-1px);box-shadow:0 12px 26px rgba(var(--theme-overlay-rgb),.1)}
.sticky-sheet{background:var(--theme-surface);color:var(--theme-text);border:1px solid var(--theme-border-soft);border-radius:18px 18px 0 0;box-shadow:0 -12px 34px rgba(var(--theme-overlay-rgb),.16)}
.sticky-sheet-head strong{color:var(--theme-text-strong);font-weight:750}
.sticky-sheet-head button{color:var(--theme-muted)}
.sticky-input,.sticky-row input[type="text"]{border-color:var(--theme-border-soft);background:var(--theme-soft);color:var(--theme-text);border-radius:9px}
.sticky-empty{border-color:var(--theme-border-soft);background:var(--theme-soft);border-radius:14px}
.sticky-empty-mark{color:var(--theme-primary)}
.sticky-empty strong{color:var(--theme-text-strong)}
.sticky-sheet-foot button{border-color:var(--theme-border-soft);border-radius:9px;background:var(--theme-soft);color:var(--theme-text)}
.sticky-sheet-foot button.primary{border-color:var(--theme-primary);background:var(--theme-primary);color:var(--theme-inverse)}
</style>