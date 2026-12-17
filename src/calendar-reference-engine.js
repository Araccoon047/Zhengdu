import { reactive } from 'vue'
import { chatState, contactDisplayName, receiveIncomingMessage } from './chat'
import { settings } from './settings'
import { go } from './store'

const CALENDAR_KEY = 'zhengdu_calendar_v1'

function readCalendarState() {
  try {
    const saved = JSON.parse(localStorage.getItem(CALENDAR_KEY) || '{}')
    return {
      firstUse: saved.firstUse || '',
      greet: saved.greet && typeof saved.greet === 'object' ? saved.greet : {},
      days: saved.days && typeof saved.days === 'object' ? saved.days : {},
      cfg: saved.cfg && typeof saved.cfg === 'object' ? saved.cfg : {},
    }
  } catch {
    return { firstUse: '', greet: {}, days: {}, cfg: {} }
  }
}

export const calendarState = reactive(readCalendarState())
const data = {
  calendar: calendarState,
  get contacts() {
    return chatState.contacts.map(c => ({ ...c, kind: 'single', chatName: contactDisplayName(c) }))
  },
  get groups() { return [] },
  get activeChat() { return chatState.activeId || chatState.contacts[0]?.id || '' },
  get chats() {
    const out = {}
    for (const c of chatState.contacts) out[c.id] = { msgs: c.messages || [], unread: 0 }
    return out
  },
}

function save() {
  try {
    localStorage.setItem(CALENDAR_KEY, JSON.stringify({
      firstUse: calendarState.firstUse || '',
      greet: calendarState.greet || {},
      days: calendarState.days || {},
      cfg: calendarState.cfg || {},
    }))
  } catch {}
}
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))
const chatNameOf = contact => contactDisplayName(contact) || contact?.name || 'TA'
function chatAvatarOf(contact) { return contact || {} }
function avatarHTML(contact) {
  if (contact?.avatarImage) return '<img src="' + escapeHTML(contact.avatarImage) + '" alt="">'
  return '<span class="initial">' + escapeHTML(contact?.avatar || chatNameOf(contact).slice(0, 1) || 'T') + '</span>'
}
function presetSayPick(pool, label) {
  if (pool === '到点提醒') return '到点了，你记着「{t}」。'
  const lines = {
    '温柔': ['今天也想对你温柔一点。', '想起你的时候，心里是软的。'],
    '开心': ['今天心情很好，想分你一点。', '有一点开心，想第一个告诉你。'],
    '愉快': ['今天过得还不错，想和你说一声。', '轻松的时候，也会想起你。'],
    '满足': ['今天很满足，想把这份安稳留给你。', '这样就很好，想和你一起记住。'],
    '放松': ['今天慢慢来，不着急。', '放松下来以后，最先想起的还是你。'],
    '安心': ['今天很安心，像你在身边一样。', '心里安定下来，就想和你说说话。'],
    '平静': ['今天很平静，没什么事，只是想留一句。', '安安静静的一天，也有一点想你。'],
    '安静': ['今天想安静一点，但还是想让你知道。', '没有太多话，留一句给你。'],
    '专注': ['今天在认真做自己的事。', '忙着手边的事，也没有忘记你。'],
    '思考中': ['今天想了很多，有一点点是关于你的。', '有些事还没想明白，先记下这一刻。'],
    '想念': ['今天有些想你。', '想你这件事，今天也没有例外。'],
    '等待': ['今天在等一个合适的时刻。', '慢慢等你来。'],
    '期待': ['今天有一点期待，想和你一起等。', '期待的事情里，有你。'],
    '牵挂': ['今天一直惦记着你。', '隔着一点距离，也还是牵挂。'],
    '疲惫': ['今天有一点累，和你说一声。', '累的时候，想起你会好一点。'],
    '孤单': ['今天有一点安静，也有一点孤单。', '想找你说话，就先写在这里。'],
    '烦恼': ['今天有些事放不下。', '有点烦恼，但还是想把今天记下来。'],
    '精神很好': ['今天精神很好，想把力气分你一点。', '状态不错，来和你说一声。'],
    '兴致高涨': ['今天兴致很高，想和你分享。', '开心得有点藏不住。'],
    '充满动力': ['今天想做好多事，也包括想你。', '有很多动力，想往前一点。'],
  }
  const list = lines[label] || ['今天也留一句话给你。']
  return list[Math.floor(Math.random() * list.length)]
}
function _categoryCards(category, cid) {
  const contact = chatState.contacts.find(c => c.id === cid) || chatState.contacts[0]
  const contactCards = (contact?.cards || []).map(card => typeof card === 'string' ? card : card?.text).filter(Boolean)
  if (category !== '主字卡') return []
  return contactCards.length ? contactCards : (settings.replyCards || []).map(card => typeof card === 'string' ? card : card?.text).filter(Boolean)
}
function showToast(text) { try { window.dispatchEvent(new CustomEvent('zhengdu-toast', { detail: String(text || '') })) } catch {} }
function nextId() { return 'cal' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7) }
function time() { return new Date().toTimeString().slice(0, 5) }
function showDeskPopup(payload) { try { window.dispatchEvent(new CustomEvent('zhengdu-calendar-reminder', { detail: payload })) } catch {} }
function switchChat(cid) { chatState.activeId = cid; chatState.activeGroupId = null }
function showView() { go('sms') }
const hb30Add = () => {}
const annList = () => []
const CAL_MOODS = [
{ k: 'tender',   e: '🤗', t: '温柔',   w: 9,  cat: '温暖' },
{ k: 'happy',    e: '😊', t: '开心',   w: 11, cat: '温暖' },
{ k: 'glad',     e: '😄', t: '愉快',   w: 10, cat: '温暖' },
{ k: 'content',  e: '☺️', t: '满足',   w: 8,  cat: '温暖' },
{ k: 'relaxed',  e: '😌', t: '放松',   w: 9,  cat: '温暖' },
{ k: 'reassured',e: '🙂', t: '安心',   w: 8,  cat: '温暖' },
{ k: 'calm',     e: '😶', t: '平静',   w: 9,  cat: '平静' },
{ k: 'quiet',    e: '🌙', t: '安静',   w: 7,  cat: '平静' },
{ k: 'focus',    e: '🧐', t: '专注',   w: 6,  cat: '平静' },
{ k: 'thinking', e: '🤔', t: '思考中', w: 7,  cat: '平静' },
{ k: 'miss',     e: '🥰', t: '想念',   w: 9,  cat: '想念' },
{ k: 'waiting',  e: '⏳', t: '等待',   w: 5,  cat: '想念' },
{ k: 'expect',   e: '🤩', t: '期待',   w: 8,  cat: '想念' },
{ k: 'caring',   e: '💭', t: '牵挂',   w: 6,  cat: '想念' },
{ k: 'weary',    e: '😪', t: '疲惫',   w: 8,  cat: '低落' },
{ k: 'lonely',   e: '🌧️', t: '孤单',  w: 5,  cat: '低落' },
{ k: 'vexed',    e: '😖', t: '烦恼',   w: 6,  cat: '低落' },
{ k: 'energetic',e: '💪', t: '精神很好', w: 7, cat: '活跃' },
{ k: 'thrilled', e: '🥳', t: '兴致高涨', w: 6, cat: '活跃' },
{ k: 'driven',   e: '⚡', t: '充满动力', w: 6, cat: '活跃' }
];
const CAL_MOOD_OF = {};
CAL_MOODS.forEach(m => { CAL_MOOD_OF[m.k] = m; });
[['spark', '🤩', '满心期待'], ['busy', '😤', '忙翻了'],
['tired', '😴', '好困'], ['down', '😔', '有点低落'], ['sick', '🤒', '不太舒服']]
.forEach(a => { if (!CAL_MOOD_OF[a[0]]) CAL_MOOD_OF[a[0]] = { k: a[0], e: a[1], t: a[2] }; });
const CAL_KINDS = [
{ k: 'trip', t: '行程' },
{ k: 'memo', t: '备忘' },
{ k: 'event', t: '事件' }
];
const CAL_KIND_OF = {};
CAL_KINDS.forEach(x => { CAL_KIND_OF[x.k] = x; });
const CAL_BELL_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>';
let _calY = 0, _calM = 0;
let _calSel = '';
let _calInited = false;
let _calEditId = '';
let _calNew = null;
let _calEd = null;
let _calNoteFor = '';
let _calMyOpen = false;
let _calTaFilter = '';
function calKeyOf(y, m, d) { return y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0'); }
function calTodayKey() { const n = new Date(); return calKeyOf(n.getFullYear(), n.getMonth(), n.getDate()); }
function calWeekdayCN(key) { return '日一二三四五六'[new Date(key + 'T12:00:00').getDay()]; }
function calDayPeek(key) { return (data.calendar && data.calendar.days && data.calendar.days[key]) || null; }
function calDayOf(key) {
if (!data.calendar) data.calendar = { greet: {}, days: {} };
if (!data.calendar.days) data.calendar.days = {};
let d = data.calendar.days[key];
if (!d) d = data.calendar.days[key] = { ta: {}, my: { k: '', e: '', t: '', note: '' }, items: [] };
if (!d.ta) d.ta = {};
if (!d.my) d.my = { k: '', e: '', t: '', note: '' };
if (!Array.isArray(d.items)) d.items = [];
return d;
}
const CAL_TIME_MODES = [['none', '不设'], ['at', '时刻'], ['range', '时段']];
const CAL_REM_MODES = [['prob', '概率'], ['must', '必定'], ['off', '不提醒']];
function calTimeModeOf(it) {
if (!it || !it.tm) return 'none';
return it.tmEnd ? 'range' : 'at';
}
function calTimeText(it) {
if (!it || !it.tm) return '';
return it.tmEnd ? (it.tm + '–' + it.tmEnd) : it.tm;
}
function _calKindRemDefault(kind) { return kind === 'memo' ? 'off' : 'prob'; }
function calItemRem(it) {
const g = calRemindCfg();
const r = (it && it.rem && typeof it.rem === 'object' && !Array.isArray(it.rem)) ? it.rem : null;
let mode;
if (r) mode = (r.mode === 'must' || r.mode === 'off') ? r.mode : 'prob';
else if (it && it.must) mode = 'must';
else mode = _calKindRemDefault(it && it.kind);
const ids = (r && Array.isArray(r.ids)) ? r.ids.filter(x => typeof x === 'string') : g.ids;
return {
mode: mode,
prob: _calInt(r && r.prob, 0, 100, g.prob),
scope: (r && r.scope === 'some') ? 'some' : ((r && r.scope === 'all') ? 'all' : g.scope),
ids: ids,
banner: (r && r.banner != null) ? (r.banner ? 1 : 0) : g.banner,
sys: (r && r.sys != null) ? (r.sys ? 1 : 0) : g.sys
};
}
function calRemindTag(it) {
if (!it || !it.tm) return '';
const r = calItemRem(it);
if (r.mode === 'off') return '不提醒';
return r.mode === 'must' ? '必定' : (r.prob + '%');
}
function _calNewDraft() {
const g = calRemindCfg();
const kind = CAL_KIND_OF[_calKind] ? _calKind : 'trip';
return {
mode: 'new', id: '', kind: kind, text: '', tmode: 'none', tm: '', tmEnd: '',
rmode: _calKindRemDefault(kind), rtouched: false, prob: g.prob,
scope: g.scope, ids: (g.ids || []).slice(), banner: g.banner, sys: g.sys
};
}
function _calDraftFromItem(it) {
const r = calItemRem(it);
return {
mode: 'edit', id: it.id, kind: it.kind || 'memo', text: it.text || '',
tmode: calTimeModeOf(it), tm: it.tm || '', tmEnd: it.tmEnd || '',
rmode: r.mode, rtouched: true, prob: r.prob,
scope: r.scope, ids: (r.ids || []).slice(), banner: r.banner, sys: r.sys
};
}
function _calRemOfDraft(d) {
const g = calRemindCfg();
const sameMode = d.rmode === _calKindRemDefault(d.kind);
const sameIds = d.scope !== 'some' || (d.ids.length === g.ids.length && d.ids.every(x => g.ids.indexOf(x) >= 0));
if (sameMode && d.prob === g.prob && d.scope === g.scope && d.banner === g.banner && d.sys === g.sys && sameIds) return null;
return {
mode: d.rmode === 'must' ? 'must' : (d.rmode === 'off' ? 'off' : 'prob'),
prob: d.prob, scope: d.scope, ids: d.scope === 'some' ? d.ids.slice() : [],
banner: d.banner ? 1 : 0, sys: d.sys ? 1 : 0
};
}
function _calChipSet(kind, pairs, cur) {
return pairs.map(a => '<button type="button" class="cal-fchip' + (String(cur) === String(a[0]) ? ' on' : '') +
'" data-cal-' + kind + '="' + a[0] + '">' + a[1] + '</button>').join('');
}
function _calChip(kind, val, label, on) {
return '<button type="button" class="cal-fchip' + (on ? ' on' : '') + '" data-cal-' + kind + '="' + val +
'" aria-pressed="' + (on ? 'true' : 'false') + '">' + label + '</button>';
}
let _calWheelFor = '';
const CAL_TROW = 44;
function _calPad2(n) { return (n < 10 ? '0' : '') + n; }
function _calWheelClose() {
_calWheelFor = '';
const wheel = document.querySelector('[data-cal-twheel]');
if (wheel) wheel.hidden = true;
}
function _calWheelOpen(mode, which) {
const d = mode === 'edit' ? _calEd : _calNew;
const wheel = document.querySelector('[data-cal-twheel]');
if (!d || !wheel) return;
_calWheelFor = which;
const m = /^(\d{1,2}):(\d{2})$/.exec((which === '1' ? d.tm : d.tmEnd) || '');
const h = m ? +m[1] : 9, mi = m ? +m[2] : 0;
const build = (n, sel, attr) => {
let s = '';
for (let i = 0; i < n; i++) s += '<div class="cal-topt' + (i === sel ? ' on' : '') + '" data-cal-' + attr + '="' + i + '">' + _calPad2(i) + '</div>';
return s;
};
const colH = wheel.querySelector('[data-cal-tcol="h"]'), colM = wheel.querySelector('[data-cal-tcol="m"]');
if (!colH || !colM) return;
wheel.hidden = false;
colH.innerHTML = build(24, h, 'wh'); colM.innerHTML = build(60, mi, 'wm');
colH.scrollTop = h * CAL_TROW; colM.scrollTop = mi * CAL_TROW;
const cap = wheel.querySelector('[data-cal-twcap]');
if (cap) cap.textContent = which === '1' ? '开始时刻' : '结束时刻';
const apply = () => _calWheelApply(mode);
colH.onscroll = apply; colM.onscroll = apply;
_calWheelApply(mode);
}
function _calWheelApply(mode) {
if (!_calWheelFor) return;
const d = mode === 'edit' ? _calEd : _calNew;
const wheel = document.querySelector('[data-cal-twheel]');
if (!d || !wheel || wheel.hidden) return;
const colH = wheel.querySelector('[data-cal-tcol="h"]'), colM = wheel.querySelector('[data-cal-tcol="m"]');
if (!colH || !colM) return;
const h = Math.min(23, Math.max(0, Math.round(colH.scrollTop / CAL_TROW)));
const mi = Math.min(59, Math.max(0, Math.round(colM.scrollTop / CAL_TROW)));
const v = _calPad2(h) + ':' + _calPad2(mi);
const wasEmpty = _calWheelFor === '1' ? !d.tm : !d.tmEnd;
if (_calWheelFor === '1') d.tm = v; else d.tmEnd = v;
const host = document.querySelector('[data-cal-form="' + mode + '"]');
const btn = host && host.querySelector('[data-cal-t="' + _calWheelFor + '"]');
if (btn) { btn.textContent = v; btn.classList.remove('empty'); }
colH.querySelectorAll('.cal-topt').forEach(el => el.classList.toggle('on', +el.dataset.calWh === h));
colM.querySelectorAll('.cal-topt').forEach(el => el.classList.toggle('on', +el.dataset.calWm === mi));
if (wasEmpty) _calFormPaint(mode);
}
function _calFormHTML(mode, d) {
const isNew = mode === 'new';
const list = ((data && data.contacts) || []).filter(c => c && c.id && c.kind !== 'group');
let who = '<div class="cal-fwho" data-cal-wholist>';
if (!list.length) who += '<p class="cal-fnone">还没有联系人——先去聊天页加一位。</p>';
else list.forEach(c => {
who += '<button type="button" class="cal-fchip' + (d.ids.indexOf(c.id) >= 0 ? ' on' : '') +
'" data-cal-who="' + escapeHTML(c.id) + '">' + escapeHTML(chatNameOf(c) || 'TA') + '</button>';
});
who += '</div>';
return '<div class="cal-form" data-cal-form="' + mode + '"' + (isNew ? '' : ' data-id="' + escapeHTML(d.id) + '"') + '>' +
'<input type="text" class="cal-ftxt"' + (isNew ? ' id="calItemText"' : '') + ' maxlength="60" autocomplete="off" ' +
'placeholder="写点什么（行程 · 备忘 · 事件）" value="' + escapeHTML(d.text || '') + '">' +
'<div class="cal-fline"><span class="cal-fk">时间</span><div class="cal-fchips">' +
_calChipSet('tmode', CAL_TIME_MODES, d.tmode) + '</div></div>' +
'<div class="cal-ftimes" data-cal-times>' +
'<button type="button" class="cal-tshow' + (d.tm ? '' : ' empty') + '" data-cal-t="1" aria-label="开始时刻">' + (d.tm ? escapeHTML(d.tm) : '--:--') + '</button>' +
'<span class="cal-ftilde" data-cal-tilde>~</span>' +
'<button type="button" class="cal-tshow' + (d.tmEnd ? '' : ' empty') + '" data-cal-t="2" aria-label="结束时刻">' + (d.tmEnd ? escapeHTML(d.tmEnd) : '--:--') + '</button>' +
'</div>' +
'<div class="cal-twheel" data-cal-twheel hidden>' +
'<div class="cal-twhead"><span data-cal-twcap>时刻</span>' +
'<button type="button" class="cal-twdone" data-cal-twdone>好</button></div>' +
'<div class="cal-tcols"><div class="cal-tcol" data-cal-tcol="h"></div><div class="cal-tcol" data-cal-tcol="m"></div></div>' +
'</div>' +
'<div class="cal-fline" data-cal-rline><span class="cal-fk">提醒</span><div class="cal-fchips">' +
_calChipSet('rmode', CAL_REM_MODES, d.rmode) + '</div></div>' +
'<div class="cal-fprob" data-cal-probrow><span class="cal-fk">记性</span><div class="cal-fstep">' +
'<button type="button" class="cal-fbtn" data-cal-probcut aria-label="概率减五">−</button>' +
'<span class="cal-fnum" data-cal-probshow>' + d.prob + '</span>' +
'<button type="button" class="cal-fbtn" data-cal-probadd aria-label="概率加五">＋</button>' +
'</div><span class="cal-unit">%</span></div>' +
'<div class="cal-fline" data-cal-who><span class="cal-fk">谁来</span><div class="cal-fchips">' +
_calChipSet('scope', [['all', '全部联系人'], ['some', '指定']], d.scope) + '</div></div>' +
who +
'<div class="cal-fline" data-cal-chan><span class="cal-fk">弹窗</span><div class="cal-fchips">' +
_calChip('chan', 'banner', '前台横幅', d.banner) + _calChip('chan', 'sys', '系统通知', d.sys) + '</div></div>' +
'<p class="cal-fnote" data-cal-note></p>' +
'<div class="cal-facts">' +
'<button type="button" class="cal-add" data-cal-save' + (isNew ? ' id="calItemAdd"' : '') + '>' + (isNew ? '添加' : '保存') + '</button>' +
(isNew ? '' : '<button type="button" class="cal-fcancel" data-cal-cancel>取消</button>') +
'</div>' +
'</div>';
}
function _calFormPaint(mode) {
const d = mode === 'edit' ? _calEd : _calNew;
const host = document.querySelector('[data-cal-form="' + mode + '"]');
if (!d || !host) return;
const q = s => host.querySelector(s);
const pick = (sel, attr, val) => host.querySelectorAll(sel).forEach(b => {
const yes = b.getAttribute(attr) === String(val);
b.classList.toggle('on', yes);
if (b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', yes ? 'true' : 'false');
});
pick('[data-cal-tmode]', 'data-cal-tmode', d.tmode);
pick('[data-cal-rmode]', 'data-cal-rmode', d.rmode);
pick('[data-cal-scope]', 'data-cal-scope', d.scope);
host.querySelectorAll('[data-cal-who]').forEach(b => b.classList.toggle('on', d.ids.indexOf(b.dataset.calWho) >= 0));
const t1 = q('[data-cal-t="1"]'), t2 = q('[data-cal-t="2"]'), tilde = q('[data-cal-tilde]'), times = q('[data-cal-times]');
if (times) times.hidden = d.tmode === 'none';
if (tilde) tilde.hidden = d.tmode !== 'range';
if (t2) t2.hidden = d.tmode !== 'range';
if (d.tmode === 'none' && _calWheelFor) _calWheelClose();
if (t1) { t1.textContent = d.tm || '--:--'; t1.classList.toggle('empty', !d.tm); }
if (t2) { t2.textContent = d.tmEnd || '--:--'; t2.classList.toggle('empty', !d.tmEnd); }
const live = d.tmode !== 'none' && !!d.tm;
const dim = el => { if (el) el.classList.toggle('cal-fdim', !live); };
dim(q('[data-cal-rline]'));
const probRow = q('[data-cal-probrow]'); if (probRow) probRow.hidden = d.rmode !== 'prob'; dim(probRow);
const num = q('[data-cal-probshow]'); if (num) num.textContent = d.prob;
const whoRow = q('[data-cal-who]'); if (whoRow) whoRow.hidden = false; dim(whoRow);
const whoList = q('[data-cal-wholist]'); if (whoList) whoList.hidden = d.scope !== 'some';
const chanRow = q('[data-cal-chan]'); if (chanRow) chanRow.hidden = false; dim(chanRow);
const chB = q('[data-cal-chan="banner"]'), chS = q('[data-cal-chan="sys"]');
[['banner', chB], ['sys', chS]].forEach(a => {
if (!a[1]) return;
const on = !!d[a[0]];
a[1].classList.toggle('on', on); a[1].setAttribute('aria-pressed', on ? 'true' : 'false');
});
const note = q('[data-cal-note]');
if (note) {
const says = [];
if (!live) says.push('没选时间＝只记一笔，不会提醒；先在「时间」里选时刻或时段，这些设定才会真的生效。');
if (d.kind === 'memo' && live) says.push('备忘默认不提醒；调成「概率」或「必定」才会响。');
if (d.tmode === 'range' && live) says.push('时段：到开始时刻提醒，「必定」会一直补到结束时刻。');
if (live && d.scope === 'some' && !d.ids.length) says.push('指定名单一个都没选＝这条不会响。');
if (live && !d.banner && !d.sys) says.push('两处弹窗都关了＝这条不会响。');
note.textContent = says.join(' ');
note.hidden = !says.length;
}
}
function _calFormSync(mode) {
const d = mode === 'edit' ? _calEd : _calNew;
const host = document.querySelector('[data-cal-form="' + mode + '"]');
if (!d || !host) return d;
const ti = host.querySelector('.cal-ftxt');
if (ti) d.text = ti.value;
return d;
}
function _calKindChipsHTML(cur) {
return '<div class="cal-kchips">' + CAL_KINDS.map(x =>
'<button type="button" class="cal-kchip' + (x.k === cur ? ' on' : '') + '" data-cal-kind="' + x.k + '">' + x.t + '</button>'
).join('') + '</div>';
}
function _calNoteOpen(mode, id) {
const body = document.getElementById('calNoteBody'), mask = document.getElementById('calNoteMask');
if (!body || !mask) return;
if (mode === 'edit') {
const day = calDayPeek(_calSel);
const it = day && (day.items || []).find(x => x.id === id);
if (!it) return;
_calEd = _calDraftFromItem(it);
_calEditId = it.id;
_calNoteFor = it.id;
body.innerHTML = _calFormHTML('edit', _calEd);
} else {
if (!_calNew) _calNew = _calNewDraft();
_calNoteFor = 'new';
body.innerHTML = _calKindChipsHTML(_calNew.kind) + _calFormHTML('new', _calNew);
}
const title = document.getElementById('calNoteTitle');
if (title) title.textContent = mode === 'edit' ? '改这一笔' : '记一笔';
mask.hidden = false;
_calFormPaint(mode);
const inp = body.querySelector('.cal-ftxt');
if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
}
function _calNoteClose() {
_calNoteFor = ''; _calEd = null; _calEditId = '';
_calWheelClose();
const body = document.getElementById('calNoteBody');
if (body) body.innerHTML = '';
const m = document.getElementById('calNoteMask');
if (m) m.hidden = true;
}
function calPickMood() {
const h = new Date().getHours();
const pool = CAL_MOODS.map(m => ({ m, w: m.w * (((m.k === 'weary' || m.k === 'lonely') && (h >= 23 || h < 5)) ? 2 : 1) }));
let sum = 0; pool.forEach(x => { sum += x.w; });
let r = Math.random() * sum;
for (const x of pool) { r -= x.w; if (r <= 0) return x.m; }
return CAL_MOODS[0];
}
function calLineFor(mood) {
if (!mood) return '';
const label = (CAL_MOOD_OF[mood.k] || mood).t || '';
const line = label && typeof presetSayPick === 'function' ? presetSayPick('日历留言', label) : '';
if (!line) return '';
const h = new Date().getHours();
const hi = (h < 5) ? '还没睡呢' : (h < 11 ? '早上好' : (h < 14 ? '中午好' : (h < 18 ? '下午好' : '晚上好')));
return hi + '，' + line;
}
const CAL_CARD_LO = 0, CAL_CARD_HI = 20;
const CAL_P_HI = 100, CAL_P_STEP = 5;
const CAL_CFG_DEF = { cardMin: 5, cardMax: 10, emoP: 60, kaoP: 50 };
function _calInt(v, lo, hi, def) {
if (v == null || v === '') return def;
const n = Math.round(Number(v));
return isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def;
}
function calCfg() {
const c = (data && data.calendar && data.calendar.cfg) || {};
let lo = _calInt(c.cardMin, CAL_CARD_LO, CAL_CARD_HI, CAL_CFG_DEF.cardMin);
let hi = _calInt(c.cardMax, CAL_CARD_LO, CAL_CARD_HI, CAL_CFG_DEF.cardMax);
if (lo > hi) { const t = lo; lo = hi; hi = t; }
return {
cardMin: lo, cardMax: hi,
emoP: _calInt(c.emoP, 0, CAL_P_HI, CAL_CFG_DEF.emoP),
kaoP: _calInt(c.kaoP, 0, CAL_P_HI, CAL_CFG_DEF.kaoP)
};
}
function calCardsFor(cid) {
if (typeof _categoryCards !== 'function') return [];
const cfg = calCfg();
if (!cfg.cardMax) return [];
const mains = _categoryCards('主字卡', cid, '');
if (!mains.length) return [];
const kaos = _categoryCards('颜文字', cid, '');
const emos = _categoryCards('emoji', cid, '');
const max = Math.min(cfg.cardMax, mains.length), min = Math.min(cfg.cardMin, max);
const n = min + Math.floor(Math.random() * (max - min + 1));
const pEmo = cfg.emoP / 100, pKao = cfg.kaoP / 100;
const pool = mains.slice(), out = [];
for (let i = 0; i < n && pool.length; i++) {
let t = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
const suf = [];
if (emos.length && Math.random() < pEmo) suf.push(emos[Math.floor(Math.random() * emos.length)]);
if (kaos.length && Math.random() < pKao) suf.push(kaos[Math.floor(Math.random() * kaos.length)]);
if (suf.length) t = t + ' ' + suf.join(' ');
out.push(t);
}
return out;
}
const CAL_GREET_FORM = 'card';
function calMaybeGreet(cid) {
if (!data || !data.chats || !data.chats[cid]) return;
const c = (data.contacts || []).find(x => x && x.id === cid);
if (!c || c.kind === 'group') return;
if (!data.calendar) data.calendar = { greet: {}, days: {} };
if (!data.calendar.greet) data.calendar.greet = {};
const today = calTodayKey();
if (data.calendar.greet[cid] === today + '|' + CAL_GREET_FORM) return;
data.calendar.greet[cid] = today + '|' + CAL_GREET_FORM;
save();
setTimeout(function () {
if (!data.chats || !data.chats[cid] || !data.calendar) return;
calGreetNow(cid);
}, 700 + Math.floor(Math.random() * 900));
}
function calGreetNow(cid) {
const mood = calPickMood();
const note = calLineFor(mood);
const cards = calCardsFor(cid);
const day = calDayOf(calTodayKey());
const at = Date.now();
const m1 = { id: nextId(), from: 'partner', text: _calCardText({ cal: { k: mood.k, e: mood.e, t: mood.t, note: note, cards: cards, at: at } }), unread: true, src: 'calendar', sourceLabels: ['日历'], sourceGroup: '日历', cal: { k: mood.k, e: mood.e, t: mood.t, note: note, cards: cards, at: at } };
receiveIncomingMessage(m1, cid);
day.ta[cid] = { k: mood.k, e: mood.e, t: mood.t, note: note, cards: cards, at: at, mid: m1.id };
save();
if (document.body.dataset.view === 'calendar') renderCalendarPage();
}
function _calClock(at) {
const n = new Date(at);
return String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
}
function _calCardText(m) {
const d = (m && m.cal) || null;
if (!d) return '';
const mood = d.t ? '心情：' + (d.e || '') + d.t : '';
const cards = (d.cards || []).join('  ');
return mood + (d.note ? (mood ? ' · ' : '') + d.note : '') + (cards ? (mood || d.note ? ' · ' : '') + cards : '');
}
function _calCardHTML(m) {
const d = (m && m.cal) || {};
let html = '<div class="bubble cal-card" data-cal-card="' + escapeHTML(String(m.id)) + '">' +
'<div class="calc-hd"><span class="calc-t">日历留言</span>' +
(d.at ? '<span class="calc-at">' + escapeHTML(_calClock(d.at)) + '</span>' : '') + '</div>' +
'<div class="calc-bd">';
if (d.t) html += '<div class="calc-mood"><span class="calc-emj">' + escapeHTML(d.e || '') + '</span>' +
'<span class="calc-mword">今天的心情是「' + escapeHTML(d.t) + '」</span></div>';
if (d.note) html += '<p class="calc-note">' + escapeHTML(d.note) + '</p>';
(d.cards || []).forEach(c => { html += '<p class="calc-note calc-cardline">' + escapeHTML(c) + '</p>'; });
return html + '</div></div>';
}
function _calBar(id, lo, hi, min, max, floor) {
const el = document.getElementById(id);
if (!el) return;
const span = Math.max(1, max - min);
const w = Math.max(floor || 0, (hi - lo) / span * 100);
const l = Math.min((lo - min) / span * 100, 100 - w);
el.style.transform = 'translateX(' + l + '%) scaleX(' + (w / 100) + ')';
}
function _calCfgRef() {
if (!data.calendar) data.calendar = { greet: {}, days: {}, cfg: {} };
if (!data.calendar.cfg || typeof data.calendar.cfg !== 'object' || Array.isArray(data.calendar.cfg)) data.calendar.cfg = {};
return data.calendar.cfg;
}
function _calCfgBump(field, delta) {
const n = calCfg();
let lo = n.cardMin, hi = n.cardMax, emo = n.emoP, kao = n.kaoP;
if (field === 'cardMin') { lo = _calInt(lo + delta, CAL_CARD_LO, CAL_CARD_HI, lo); if (lo > hi) hi = lo; }
else if (field === 'cardMax') { hi = _calInt(hi + delta, CAL_CARD_LO, CAL_CARD_HI, hi); if (hi < lo) lo = hi; }
else if (field === 'emoP') emo = _calInt(emo + delta, 0, CAL_P_HI, emo);
else if (field === 'kaoP') kao = _calInt(kao + delta, 0, CAL_P_HI, kao);
else return;
const ref = _calCfgRef();
ref.cardMin = lo; ref.cardMax = hi; ref.emoP = emo; ref.kaoP = kao;
save();
_calPaintSet();
}
function _calCfgReset() {
const ref = _calCfgRef();
ref.cardMin = CAL_CFG_DEF.cardMin; ref.cardMax = CAL_CFG_DEF.cardMax;
ref.emoP = CAL_CFG_DEF.emoP; ref.kaoP = CAL_CFG_DEF.kaoP;
save();
_calPaintSet();
if (typeof showToast === 'function') showToast('已恢复出厂：5 ~ 10 张 ∶ emoji 60% ∶ 颜文字 50%');
}
function _calPrevCID() {
const list = ((data && data.contacts) || []).filter(c => c && c.id && c.kind !== 'group');
if (!list.length) return '';
return (data.activeChat && list.some(c => c.id === data.activeChat)) ? data.activeChat : list[0].id;
}
function _calPrevPaint() {
const host = document.getElementById('calSetPrev');
if (!host) return;
const cid = _calPrevCID();
const c = ((data && data.contacts) || []).find(x => x && x.id === cid) || {};
const mood = calPickMood();
const cards = cid ? calCardsFor(cid) : [];
const d = { k: mood.k, e: mood.e, t: mood.t, note: calLineFor(mood), cards: cards, at: Date.now() };
const av = '<span class="mini-avatar">' + ((typeof avatarHTML === 'function')
? avatarHTML((typeof chatAvatarOf === 'function') ? chatAvatarOf(c) : '') : '') + '</span>';
host.innerHTML = (cid ? av : '') + '<span class="bubble-wrap">'
+ _calCardHTML({ id: 'cal-set-prev', from: 'partner', cal: d }) + '</span>';
const note = document.getElementById('calSetPrevNote');
if (note) {
note.textContent = !cid ? '还没有一位联系人，这张预览只有心情和留言——先去聊天页加一位。'
: (!cards.length ? '这位现在抽不出字卡（TA 能用的「主字卡」那一池是空的，或最多那张被调到了 0）——卡上就只剩心情和一句留言。' : '');
}
}
function _calPaintSet() {
const cfg = calCfg();
const put = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
put('calCardLoShow', cfg.cardMin); put('calCardHiShow', cfg.cardMax);
put('calCardSum', cfg.cardMin + ' ~ ' + cfg.cardMax + ' 张');
put('calEmoShow', cfg.emoP); put('calEmoSum', cfg.emoP + '%');
put('calKaoShow', cfg.kaoP); put('calKaoSum', cfg.kaoP + '%');
const dis = (id, v) => { const el = document.getElementById(id); if (el) el.disabled = !!v; };
dis('calCardLoCut', cfg.cardMin <= CAL_CARD_LO); dis('calCardLoAdd', cfg.cardMin >= CAL_CARD_HI);
dis('calCardHiCut', cfg.cardMax <= CAL_CARD_LO); dis('calCardHiAdd', cfg.cardMax >= CAL_CARD_HI);
dis('calEmoCut', cfg.emoP <= 0); dis('calEmoAdd', cfg.emoP >= CAL_P_HI);
dis('calKaoCut', cfg.kaoP <= 0); dis('calKaoAdd', cfg.kaoP >= CAL_P_HI);
_calBar('calCardBar', cfg.cardMin, cfg.cardMax, CAL_CARD_LO, CAL_CARD_HI, 6);
_calBar('calEmoBar', 0, cfg.emoP, 0, CAL_P_HI, 0);
_calBar('calKaoBar', 0, cfg.kaoP, 0, CAL_P_HI, 0);
_calPrevPaint();
_calRemindPaint();
}
function _calOpenSet() {
_calPaintSet();
const m = document.getElementById('calSetMask');
if (m) m.hidden = false;
}
function _calCloseSet() { const m = document.getElementById('calSetMask'); if (m) m.hidden = true; }
function _calRemindRef() {
const cfg = _calCfgRef();
if (!cfg.remind || typeof cfg.remind !== 'object' || Array.isArray(cfg.remind)) cfg.remind = {};
return cfg.remind;
}
function _calRemindSet(field, val) {
const ref = _calRemindRef();
if (field === 'banner' || field === 'sys') ref[field] = val ? 1 : 0;
else if (field === 'scope') ref.scope = val === 'some' ? 'some' : 'all';
else return;
save(); _calRemindPaint();
}
function _calRemindBump(d) {
const ref = _calRemindRef();
ref.prob = _calInt(calRemindCfg().prob + d, 0, 100, CAL_REMIND_DEF.prob);
save(); _calRemindPaint();
}
function _calRemindPermNote() {
const el = document.getElementById('calRemPermNote');
const btn = document.getElementById('calRemPermBtn');
if (!el) return;
let perm = 'unsupported';
try { perm = ('Notification' in window) ? Notification.permission : 'unsupported'; } catch (e) {}
if (perm === 'granted') { el.textContent = '系统通知权限已批，后台也弹得出。页面被系统整个关掉时两处都弹不了（与后台听歌同一条边界）。'; if (btn) btn.hidden = true; }
else if (perm === 'denied') { el.textContent = '系统通知权限被拒了——去系统设置里给这台浏览器开通知，这里才弹得出；前台横幅不受影响。'; if (btn) btn.hidden = true; }
else if (perm === 'default') { el.textContent = '系统通知还没批过权限——批一次，后台也能弹。'; if (btn) btn.hidden = false; }
else { el.textContent = '这台浏览器不支持系统通知，前台横幅不受影响。'; if (btn) btn.hidden = true; }
}
function _calRemindPaint() {
const cfg = calRemindCfg();
const tg = (id, on) => { const el = document.getElementById(id); if (el) { el.classList.toggle('off', !on); el.setAttribute('aria-pressed', on ? 'true' : 'false'); } };
tg('calRemBanner', cfg.banner); tg('calRemSys', cfg.sys);
const scopeRow = document.getElementById('calRemScope');
if (scopeRow) scopeRow.querySelectorAll('.contact-chip').forEach(b => b.classList.toggle('active', (b.dataset.calRemscope || 'all') === cfg.scope));
const who = document.getElementById('calRemWho');
if (who) {
const list = ((data && data.contacts) || []).filter(c => c && c.id && c.kind !== 'group');
let html = '';
list.forEach(c => {
const on = cfg.ids.indexOf(c.id) >= 0;
html += '<button type="button" class="contact-chip' + (on ? ' active' : '') + '" data-cal-remwho="' + escapeHTML(c.id) + '">' + escapeHTML(chatNameOf(c) || 'TA') + '</button>';
});
who.innerHTML = html || '<p class="sx-rng" style="margin:2px 0 0">还没有联系人——先去聊天页加一位。</p>';
who.hidden = cfg.scope !== 'some';
}
const put = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
put('calProbShow', cfg.prob); put('calProbSum', cfg.prob + '%');
const dis = (id, v) => { const el = document.getElementById(id); if (el) el.disabled = !!v; };
dis('calProbCut', cfg.prob <= 0); dis('calProbAdd', cfg.prob >= 100);
_calBar('calProbBar', 0, cfg.prob, 0, 100, 0);
_calRemindPermNote();
}
function calAnnOf(key) {
const list = (typeof annList === 'function') ? annList() : [];
if (!list.length) return [];
const md = String(key).slice(5);
const out = [];
list.forEach(a => {
if (!a || !a.date) return;
if (a.yearly) { if (String(a.date).slice(-5) === md) out.push(a); }
else if (String(a.date) === key) out.push(a);
});
return out;
}
function _calAnnWho(a) {
if (!a.contactId) return '通用';
const c = (data.contacts || []).find(x => x && x.id === a.contactId);
if (!c) return '已删除的联系人';
return (typeof fixedNameOf === 'function') ? fixedNameOf(c) : (chatNameOf(c) || 'TA');
}
function _calAnnLine(a) {
if (a.yearly) {
const p = String(a.date).split('-');
return '每年 ' + (+p[p.length - 2]) + ' 月 ' + (+p[p.length - 1]) + ' 日';
}
const d0 = new Date(a.date + 'T00:00:00');
if (isNaN(d0.getTime())) return '';
const diff = Math.round((new Date(calTodayKey() + 'T00:00:00') - d0) / 864e5);
if (diff === 0) return '就是今天';
return diff > 0 ? '第 ' + (diff + 1) + ' 天' : '还有 ' + (-diff) + ' 天';
}
function calJumpToDay(key) {
const dt = new Date(key + 'T12:00:00');
if (isNaN(dt.getTime())) return;
_calY = dt.getFullYear(); _calM = dt.getMonth(); _calSel = key; _calInited = true;
if (typeof showView === 'function') showView('calendar');
else renderCalendarPage();
}
const CAL_REMIND_DEF = { banner: 1, sys: 1, scope: 'all', ids: [], prob: 80 };
function calRemindCfg() {
const c = (data && data.calendar && data.calendar.cfg && data.calendar.cfg.remind) || {};
return {
banner: c.banner === 0 ? 0 : 1,
sys: c.sys === 0 ? 0 : 1,
scope: c.scope === 'some' ? 'some' : 'all',
ids: Array.isArray(c.ids) ? c.ids.filter(x => typeof x === 'string') : [],
prob: _calInt(c.prob, 0, 100, CAL_REMIND_DEF.prob)
};
}
function calRemindParticipants(cfg) {
let list = ((data && data.contacts) || []).filter(c => c && c.id && c.kind !== 'group');
if (cfg.scope === 'some') list = list.filter(c => cfg.ids.indexOf(c.id) >= 0);
return list;
}
function _calRemindFire(cfg, it, parts) {
const who = parts[Math.floor(Math.random() * parts.length)] || {};
const name = (typeof chatNameOf === 'function') ? chatNameOf(who) : 'TA';
const label = (CAL_KIND_OF[it.kind] || {}).t || '';
const say = label && typeof presetSayPick === 'function' ? presetSayPick('到点提醒', label) : '';
if (!say) return;
const text = say.replace(/\{t\}/g, () => it.text || '');
if (cfg.banner && typeof showDeskPopup === 'function') {
showDeskPopup({
uid: 'calrem:' + it.id, name: name,
avatar: (typeof chatAvatarOf === 'function') ? chatAvatarOf(who) : '',
text: text, onClick: function () { calJumpToDay(calTodayKey()); }
});
}
if (cfg.sys && typeof window.sysNotifySend === 'function') {
try { window.sysNotifySend(name, { body: text, tag: 'calrem-' + it.id, icon: (typeof chatAvatarOf === 'function') ? chatAvatarOf(who) : '' }); } catch (e) {}
}
}
function calRemindTick() {
try { window.__ltTag && window.__ltTag('日历节拍'); } catch (e0) {}
if (typeof featOff === 'function' && featOff('calendar')) return;
if (!data || !data.calendar) return;
const day = calDayPeek(calTodayKey());
if (!day || !Array.isArray(day.items) || !day.items.length) return;
const n = new Date();
const cur = n.getHours() * 60 + n.getMinutes();
let dirty = false;
day.items.forEach(it => {
if (!it || it.done || it.notified) return;
if (it.kind !== 'trip' && it.kind !== 'event') return;
const cfg = calItemRem(it);
if (cfg.mode === 'off') return;
if (!cfg.banner && !cfg.sys) return;
const parts = calRemindParticipants(cfg);
if (!parts.length) return;
const p = /^(\d{1,2}):(\d{2})$/.exec(it.tm);
if (!p) return;
const tm = (+p[1]) * 60 + (+p[2]);
if (cur < tm) return;
if (it.must) { _calRemindFire(cfg, it, parts); it.notified = 1; dirty = true; return; }
if (cur - tm > 1) { it.notified = 2; dirty = true; return; }
if (Math.random() * 100 < cfg.prob) { _calRemindFire(cfg, it, parts); it.notified = 1; }
else it.notified = 2;
dirty = true;
});
if (dirty) save();
}

function renderCalendarPageInternal() {
if (!_calInited) {
const n = new Date();
_calY = n.getFullYear(); _calM = n.getMonth(); _calSel = calTodayKey(); _calInited = true;
}
_calRenderMonth();
_calRenderDay();
}
function _calRenderMonth() {
const title = document.getElementById('calMonthTitle');
if (title) title.textContent = _calY + '年' + (_calM + 1) + '月';
const grid = document.getElementById('calGrid');
if (!grid) return;
const first = new Date(_calY, _calM, 1);
const lead = first.getDay();
const nDays = new Date(_calY, _calM + 1, 0).getDate();
const today = calTodayKey();
const n = new Date();
const isCur = (_calY === n.getFullYear() && _calM === n.getMonth());
let html = '';
let sumTa = 0, sumMy = 0, sumItems = 0;
for (let i = 0; i < lead; i++) html += '<span class="cal-cell cal-blank"></span>';
for (let d = 1; d <= nDays; d++) {
const key = calKeyOf(_calY, _calM, d);
const day = calDayPeek(key);
let marks = '';
const annN = calAnnOf(key).length;
if (day) {
const taKeys = Object.keys(day.ta || {});
if (taKeys.length) {
marks += '<i class="cal-mk">' + escapeHTML(day.ta[taKeys[0]].e || '') + '</i>';
if (taKeys.length > 1) marks += '<i class="cal-mk">' + escapeHTML((day.ta[taKeys[1]].e || '')) + '</i>';
if (taKeys.length > 2) marks += '<i class="cal-mk cal-mk-more">+' + (taKeys.length - 2) + '</i>';
sumTa++;
}
if (day.my && day.my.k && CAL_MOOD_OF[day.my.k]) { marks += '<i class="cal-mk cal-mk-me">' + escapeHTML(CAL_MOOD_OF[day.my.k].e) + '</i>'; sumMy++; }
const dots = { trip: 0, memo: 0, event: 0 };
(day.items || []).forEach(it => { if (dots[it.kind] != null) dots[it.kind]++; });
sumItems += (day.items || []).length;
let ds = '';
if (annN) ds += '<i class="cal-dot cal-d-ann"></i>';
if (dots.trip) ds += '<i class="cal-dot cal-d-trip"></i>';
if (dots.event) ds += '<i class="cal-dot cal-d-event"></i>';
if (dots.memo) ds += '<i class="cal-dot cal-d-memo"></i>';
if (ds) marks += '<span class="cal-dots">' + ds + '</span>';
}
html += '<button type="button" class="cal-cell' + (key === today ? ' is-today' : '') + (key === _calSel ? ' is-sel' : '') + '" data-cal-day="' + key + '">' +
'<b>' + d + '</b><span class="cal-mks">' + marks + '</span></button>';
}
grid.innerHTML = html;
const back = document.getElementById('calBackToday');
if (back) back.hidden = isCur;
const mrow = document.getElementById('calMonths');
if (mrow) mrow.querySelectorAll('.cal-mon').forEach(b => b.classList.toggle('on', +b.dataset.calMon === _calM));
const sum = document.getElementById('calSummary');
if (sum) {
const parts = [];
if (sumTa) parts.push('TA 来过 ' + sumTa + ' 天');
if (sumMy) parts.push('你记了 ' + sumMy + ' 天心情');
if (sumItems) parts.push('记了 ' + sumItems + ' 笔事');
sum.textContent = parts.length ? ('这个月 · ' + parts.join(' · ')) : '这个月还没有记下什么。';
}
}
function _calRenderDay() {
const box = document.getElementById('calDayPanel');
if (!box) return;
const key = _calSel || calTodayKey();
const day = calDayPeek(key) || { ta: {}, my: { k: '', e: '', t: '', note: '' }, items: [] };
const dt = new Date(key + 'T12:00:00');
const dNum = dt.getDate(), isToday = key === calTodayKey();
let html = '';
html += '<div class="cal-dhead"><b>' + (dt.getMonth() + 1) + '月' + dNum + '日</b><span>星期' + calWeekdayCN(key) + '</span>' + (isToday ? '<i class="cal-dtoday">今天</i>' : '') + '</div>';
const anns = calAnnOf(key);
if (anns.length) {
html += '<div class="cal-sec"><div class="cal-st">纪念日</div>';
anns.forEach(a => {
const line = _calAnnLine(a);
html += '<div class="cal-ann"><b>' + escapeHTML(a.name || '纪念日') + '</b>' +
'<span>' + escapeHTML(_calAnnWho(a)) + '</span>' + (line ? '<i>' + escapeHTML(line) + '</i>' : '') + '</div>';
});
html += '</div>';
}
const taKeys = Object.keys(day.ta || {}).sort((a, b) => (day.ta[a].at || 0) - (day.ta[b].at || 0));
if (_calTaFilter && taKeys.indexOf(_calTaFilter) < 0) _calTaFilter = '';
const showKeys = _calTaFilter ? taKeys.filter(k => k === _calTaFilter) : taKeys;
html += '<div class="cal-sec"><div class="cal-st">TA 的心情 · 留言</div>';
if (taKeys.length > 1) {
html += '<div class="cal-tafilter">';
html += '<button type="button" class="cal-taf' + (_calTaFilter === '' ? ' on' : '') + '" data-cal-taf="">全部</button>';
taKeys.forEach(cid => {
const c = (data.contacts || []).find(x => x && x.id === cid) || {};
html += '<button type="button" class="cal-taf' + (_calTaFilter === cid ? ' on' : '') + '" data-cal-taf="' + escapeHTML(cid) + '">' + escapeHTML(chatNameOf(c) || 'TA') + '</button>';
});
html += '</div>';
}
if (!showKeys.length) {
html += '<p class="cal-none">这一天还没有 TA 的心情——去和 TA 说说话，当天第一面收到的那句会记在这里。</p>';
} else {
showKeys.forEach(cid => {
const c = (data.contacts || []).find(x => x && x.id === cid) || {};
const t = day.ta[cid] || {};
const cards = (t.cards || []).map(x => '<p class="cal-tacard">' + escapeHTML(x) + '</p>').join('');
const canGo = !!t.mid && data.chats && data.chats[cid];
html += '<div class="cal-ta' + (canGo ? ' cal-ta-go' : '') + '"' + (canGo ? ' data-cal-goto="' + escapeHTML(cid) + '" data-cal-mid="' + escapeHTML(String(t.mid)) + '" title="去聊天里看这张卡"' : '') + '>' +
'<span class="cal-tav">' + avatarHTML(chatAvatarOf(c)) + '</span>' +
'<div class="cal-tamain"><div class="cal-taname">' + escapeHTML(chatNameOf(c) || 'TA') +
'<i class="cal-tamood">' + escapeHTML(t.e || '') + ' ' + escapeHTML(t.t || '') + '</i></div>' +
(t.note ? '<p class="cal-tanote">' + escapeHTML(t.note) + '</p>' : '') +
(cards ? '<div class="cal-tacards">' + cards + '</div>' : '') + '</div></div>';
});
}
html += '</div>';
const my = day.my || {};
const myMood = (my.k && CAL_MOOD_OF[my.k]) || null;
const myHas = !!(myMood || my.note);
html += '<div class="cal-sec"><div class="cal-st">我的心情 · 留言</div>';
if (!_calMyOpen) {
const face = myMood ? myMood.e
: '<svg class="cal-mypen" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
html += '<button type="button" class="cal-myrow" data-cal-myopen>' +
'<span class="cal-myface">' + face + '</span>' +
'<span class="cal-mymain"><span class="cal-myk">' + (myMood ? escapeHTML(myMood.t) : '还没记今天的心情') + '</span>' +
(my.note ? '<span class="cal-mynotep">' + escapeHTML(my.note) + '</span>' : '') + '</span>' +
'<i class="cal-mygo">' + (myHas ? '改一改' : '写留言') + '</i></button>';
} else {
html += '<div class="cal-mchips">';
CAL_MOODS.forEach(m => {
html += '<button type="button" class="cal-mchip' + (my.k === m.k ? ' on' : '') + '" data-cal-mood="' + m.k + '">' + m.e + ' ' + m.t + '</button>';
});
html += '</div><textarea class="cal-mnote" id="calMyNote" rows="2" maxlength="120" placeholder="给今天留一句话（可空）">' + escapeHTML(my.note || '') + '</textarea>' +
'<button type="button" class="cal-mydone" id="calMyDone">收起</button>';
}
html += '</div>';
html += '<div class="cal-sec"><div class="cal-st">记一笔</div>' +
'<button type="button" class="cal-myrow" data-cal-noteopen="1">' +
'<span class="cal-myface">＋</span>' +
'<span class="cal-mymain"><span class="cal-myk">行程 · 备忘 · 事件</span>' +
'<span class="cal-mynotep">写一句要记的事 · 定时间 · 设提醒</span></span>' +
'<i class="cal-mygo">添加</i></button>';
const items = (day.items || []).slice().sort((a, b) => {
if (!!a.done !== !!b.done) return a.done ? 1 : -1;
if (a.tm !== b.tm) return (a.tm || '99:99') < (b.tm || '99:99') ? -1 : 1;
return (a.id > b.id ? 1 : -1);
});
if (!items.length) html += '<p class="cal-none">这一天还没有记的事。</p>';
else {
html += '<div class="cal-items">';
items.forEach(it => {
const kd = CAL_KIND_OF[it.kind] || CAL_KIND_OF.memo;
html += '<div class="cal-item' + (it.done ? ' done' : '') + '">' +
'<button type="button" class="cal-chk" data-cal-chk="' + it.id + '" aria-label="完成">' + (it.done ? '✓' : '') + '</button>' +
'<i class="cal-kind cal-k-' + it.kind + '">' + kd.t + '</i>' +
'<span class="cal-txt" data-cal-edit="' + it.id + '">' + escapeHTML(it.text || '') + '</span>';
const tm = calTimeText(it);
html += (tm ? '<span class="cal-tm">' + tm + '</span>' : '');
const canRemind = (it.kind === 'trip' || it.kind === 'event') && !!it.tm;
const remMode = canRemind ? calItemRem(it).mode : 'off';
const tag = canRemind ? calRemindTag(it) : '';
html += (tag ? '<button type="button" class="cal-rtag' + (remMode === 'must' ? ' is-must' : '') + '" data-cal-edit="' + it.id + '" aria-label="这条的提醒设置" title="改时间与提醒">' + tag + '</button>' : '') +
(canRemind ? '<button type="button" class="cal-bell' + (remMode === 'must' ? ' on' : '') + '" data-cal-must="' + it.id + '" aria-label="到点必定提醒" aria-pressed="' + (remMode === 'must' ? 'true' : 'false') + '" title="必定提醒（不看概率）">' + CAL_BELL_SVG + '</button>' : '') +
'<button type="button" class="cal-x" data-cal-del="' + it.id + '" aria-label="删除">×</button></div>';
});
html += '</div>';
}
html += '</div>';
box.innerHTML = html;
}
let _calKind = 'trip';
function _calFormClick(e) {
if (_calWheelFor && !e.target.closest('[data-cal-twheel]') && !e.target.closest('.cal-tshow')) _calWheelClose();
const kindBtn = e.target.closest('[data-cal-kind]');
if (kindBtn) {
_calKind = kindBtn.dataset.calKind;
if (!_calNew) _calNew = _calNewDraft();
_calNew.kind = _calKind;
if (!_calNew.rtouched) _calNew.rmode = _calKindRemDefault(_calKind);
const nb = document.getElementById('calNoteBody');
if (nb) nb.querySelectorAll('.cal-kchip').forEach(b => b.classList.toggle('on', b.dataset.calKind === _calKind));
_calFormPaint('new');
return;
}
const fhost = e.target.closest('[data-cal-form]');
if (!fhost) return;
const mode = fhost.dataset.calForm;
const d = mode === 'edit' ? _calEd : _calNew;
if (!d) return;
const tsb = e.target.closest('.cal-tshow');
if (tsb) {
const which = tsb.getAttribute('data-cal-t');
if (_calWheelFor === which) _calWheelClose(); else _calWheelOpen(mode, which);
return;
}
if (e.target.closest('[data-cal-twdone]')) { _calWheelClose(); return; }
const tb = e.target.closest('[data-cal-tmode]');
if (tb) { _calFormSync(mode); d.tmode = tb.dataset.calTmode; if (d.tmode === 'at') d.tmEnd = ''; _calFormPaint(mode); return; }
const rb = e.target.closest('[data-cal-rmode]');
if (rb) { d.rmode = rb.dataset.calRmode; d.rtouched = true; _calFormPaint(mode); return; }
const sb = e.target.closest('[data-cal-scope]');
if (sb) { d.scope = sb.dataset.calScope; _calFormPaint(mode); return; }
const wb = e.target.closest('[data-cal-who]');
if (wb) { const i = d.ids.indexOf(wb.dataset.calWho); if (i >= 0) d.ids.splice(i, 1); else d.ids.push(wb.dataset.calWho); _calFormPaint(mode); return; }
const cb = e.target.closest('[data-cal-chan]');
if (cb) { if (cb.dataset.calChan === 'banner') d.banner = d.banner ? 0 : 1; else d.sys = d.sys ? 0 : 1; _calFormPaint(mode); return; }
if (e.target.closest('[data-cal-probcut]')) { d.prob = Math.max(0, d.prob - CAL_P_STEP); _calFormPaint(mode); return; }
if (e.target.closest('[data-cal-probadd]')) { d.prob = Math.min(100, d.prob + CAL_P_STEP); _calFormPaint(mode); return; }
if (e.target.closest('[data-cal-save]')) { _calSaveDraft(mode); return; }
if (e.target.closest('[data-cal-cancel]')) { _calNoteClose(); }
}
function _calBindOnce() {
const grid = document.getElementById('calGrid');
if (grid) grid.addEventListener('click', e => {
const cell = e.target.closest('[data-cal-day]');
if (!cell) return;
_calSel = cell.dataset.calDay;
_calEditId = '';
_calRenderMonth(); _calRenderDay();
});
const prev = document.getElementById('calPrev'), next = document.getElementById('calNext');
if (prev) prev.addEventListener('click', () => { _calM--; if (_calM < 0) { _calM = 11; _calY--; } _calRenderMonth(); _calRenderDay(); });
if (next) next.addEventListener('click', () => { _calM++; if (_calM > 11) { _calM = 0; _calY++; } _calRenderMonth(); _calRenderDay(); });
const monthsRow = document.getElementById('calMonths');
if (monthsRow && !monthsRow.childElementCount) {
let mh = '';
for (let i = 0; i < 12; i++) mh += '<button type="button" class="cal-mon" data-cal-mon="' + i + '">' + (i + 1) + '月</button>';
monthsRow.innerHTML = mh;
}
if (monthsRow) monthsRow.addEventListener('click', e => {
const b = e.target.closest('[data-cal-mon]');
if (!b) return;
_calM = +b.dataset.calMon;
_calRenderMonth(); _calRenderDay();
});
if (grid) {
let swx = 0, swy = 0, swOn = false;
grid.addEventListener('touchstart', e => {
const t = e.changedTouches && e.changedTouches[0];
if (!t) return;
swx = t.clientX; swy = t.clientY; swOn = true;
}, { passive: true });
grid.addEventListener('touchend', e => {
if (!swOn) return;
swOn = false;
const t = e.changedTouches && e.changedTouches[0];
if (!t) return;
const dx = t.clientX - swx, dy = t.clientY - swy;
if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
_calM += dx < 0 ? 1 : -1;
if (_calM > 11) { _calM = 0; _calY++; }
if (_calM < 0) { _calM = 11; _calY--; }
_calRenderMonth(); _calRenderDay();
}, { passive: true });
}
const back = document.getElementById('calBackToday');
if (back) back.addEventListener('click', () => { const n = new Date(); _calY = n.getFullYear(); _calM = n.getMonth(); _calSel = calTodayKey(); _calRenderMonth(); _calRenderDay(); });
const panel = document.getElementById('calDayPanel');
if (!panel) return;
panel.addEventListener('click', e => {
const taf = e.target.closest('[data-cal-taf]');
if (taf) {
_calTaFilter = taf.dataset.calTaf || '';
_calRenderDay();
return;
}
const go = e.target.closest('[data-cal-goto]');
if (go) {
const cid = go.dataset.calGoto, mid = go.dataset.calMid || '';
if (data.chats && data.chats[cid]) {
if (typeof switchChat === 'function') switchChat(cid);
if (typeof showView === 'function') showView('chat');
if (mid && typeof jumpToMessage === 'function') setTimeout(function () { jumpToMessage(mid); }, 350);
}
return;
}
const bell = e.target.closest('[data-cal-must]');
if (bell) {
const day = calDayOf(_calSel);
const it = (day.items || []).find(x => x.id === bell.dataset.calMust);
if (it) {
const cur = calItemRem(it).mode === 'must';
it.must = cur ? 0 : 1;
if (it.rem && typeof it.rem === 'object' && !Array.isArray(it.rem)) {
if (!cur) it.rem.mode = 'must';
else if (it.rem.mode === 'must') it.rem.mode = 'prob';
}
save(); _calRenderDay();
}
return;
}
if (e.target.closest('[data-cal-myopen]')) {
_calMyOpen = true;
_calRenderDay();
const ta0 = document.getElementById('calMyNote');
if (ta0) { ta0.focus(); ta0.setSelectionRange(ta0.value.length, ta0.value.length); }
return;
}
if (e.target.closest('#calMyDone')) {
_calMyOpen = false;
_calRenderDay(); _calRenderMonth();
return;
}
const moodBtn = e.target.closest('[data-cal-mood]');
if (moodBtn) {
const day = calDayOf(_calSel);
const k = moodBtn.dataset.calMood;
day.my.k = (day.my.k === k) ? '' : k;
const m = CAL_MOOD_OF[day.my.k] || {};
day.my.e = m.e || ''; day.my.t = m.t || '';
save(); _calRenderDay(); _calRenderMonth();
return;
}
if (e.target.closest('[data-cal-noteopen]')) { _calNoteOpen('new'); return; }
const chk = e.target.closest('[data-cal-chk]');
if (chk) {
const day = calDayOf(_calSel);
const it = (day.items || []).find(x => x.id === chk.dataset.calChk);
if (it) { it.done = it.done ? 0 : 1; save(); _calRenderDay(); _calRenderMonth(); }
return;
}
const del = e.target.closest('[data-cal-del]');
if (del) {
const day = calDayOf(_calSel);
day.items = (day.items || []).filter(x => x.id !== del.dataset.calDel);
if (_calEditId === del.dataset.calDel) _calEditId = '';
save(); _calRenderDay(); _calRenderMonth();
return;
}
const edit = e.target.closest('[data-cal-edit]');
if (edit) { _calNoteOpen('edit', edit.dataset.calEdit); return; }
});
panel.addEventListener('input', e => {
if (e.target && e.target.id === 'calMyNote') {
calDayOf(_calSel).my.note = e.target.value.slice(0, 120);
save();
}
});
const noteMask = document.getElementById('calNoteMask'), noteBody = document.getElementById('calNoteBody');
const noteClose = document.getElementById('calNoteClose');
if (noteClose) noteClose.addEventListener('click', _calNoteClose);
if (noteMask) noteMask.addEventListener('click', e => {
if (e.target === noteMask) { _calNoteClose(); return; }
_calFormClick(e);
});
if (noteBody) noteBody.addEventListener('keydown', e => {
if (e.key !== 'Enter' || !(e.target && e.target.classList && e.target.classList.contains('cal-ftxt'))) return;
e.preventDefault();
_calSaveDraft(_calNoteFor === 'new' ? 'new' : 'edit');
});
const setBtn = document.getElementById('calSetBtn');
const setMask = document.getElementById('calSetMask');
if (setBtn) setBtn.addEventListener('click', _calOpenSet);
const setClose = document.getElementById('calSetClose');
if (setClose) setClose.addEventListener('click', _calCloseSet);
if (setMask) setMask.addEventListener('click', e => { if (e.target === setMask) _calCloseSet(); });
[['calCardLoCut', 'cardMin', -1], ['calCardLoAdd', 'cardMin', 1],
['calCardHiCut', 'cardMax', -1], ['calCardHiAdd', 'cardMax', 1],
['calEmoCut', 'emoP', -CAL_P_STEP], ['calEmoAdd', 'emoP', CAL_P_STEP],
['calKaoCut', 'kaoP', -CAL_P_STEP], ['calKaoAdd', 'kaoP', CAL_P_STEP]].forEach(a => {
const el = document.getElementById(a[0]);
if (el) el.addEventListener('click', () => _calCfgBump(a[1], a[2]));
});
const cfgReset = document.getElementById('calCfgReset');
if (cfgReset) cfgReset.addEventListener('click', _calCfgReset);
const remBanner = document.getElementById('calRemBanner');
if (remBanner) remBanner.addEventListener('click', () => _calRemindSet('banner', calRemindCfg().banner ? 0 : 1));
const remSys = document.getElementById('calRemSys');
if (remSys) remSys.addEventListener('click', () => _calRemindSet('sys', calRemindCfg().sys ? 0 : 1));
const permBtn = document.getElementById('calRemPermBtn');
if (permBtn) permBtn.addEventListener('click', () => {
if (typeof window.nbAskPerm === 'function') window.nbAskPerm(function () { _calRemindPermNote(); });
});
const scopeRow = document.getElementById('calRemScope');
if (scopeRow) scopeRow.addEventListener('click', e => {
const chip = e.target.closest('[data-cal-remscope]');
if (chip) { _calRemindSet('scope', chip.dataset.calRemscope); }
});
const whoRow = document.getElementById('calRemWho');
if (whoRow) whoRow.addEventListener('click', e => {
const chip = e.target.closest('[data-cal-remwho]');
if (!chip) return;
const cfg = calRemindCfg();
const ids = cfg.ids.slice();
const i = ids.indexOf(chip.dataset.calRemwho);
if (i >= 0) ids.splice(i, 1); else ids.push(chip.dataset.calRemwho);
_calRemindRef().ids = ids;
save(); _calRemindPaint();
});
const probCut = document.getElementById('calProbCut'), probAdd = document.getElementById('calProbAdd');
if (probCut) probCut.addEventListener('click', () => _calRemindBump(-CAL_P_STEP));
if (probAdd) probAdd.addEventListener('click', () => _calRemindBump(CAL_P_STEP));
}
function _calSaveDraft(mode) {
const d = _calFormSync(mode);
if (!d) return;
const text = (d.text || '').trim();
if (!text) { if (typeof showToast === 'function') showToast('先写一句要记的事'); return; }
if (d.tmode !== 'none' && !d.tm) { if (typeof showToast === 'function') showToast('选个时刻，或者把时间拨回「不设」'); return; }
if (d.tmode === 'range') {
if (!d.tmEnd) { if (typeof showToast === 'function') showToast('时段要有结束时刻'); return; }
if (d.tmEnd <= d.tm) { if (typeof showToast === 'function') showToast('结束要晚于开始'); return; }
}
const rem = _calRemOfDraft(d);
const day = calDayOf(_calSel);
if (mode === 'edit') {
const it = (day.items || []).find(x => x.id === d.id);
if (it) {
it.text = text;
it.tm = d.tmode === 'none' ? '' : d.tm;
it.tmEnd = d.tmode === 'range' ? d.tmEnd : '';
if (rem) it.rem = rem; else delete it.rem;
it.must = (rem && rem.mode === 'must') ? 1 : 0;
it.notified = 0;
}
_calEd = null; _calEditId = '';
} else {
const it = {
id: 'ci' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
kind: d.kind, text: text,
tm: d.tmode === 'none' ? '' : d.tm,
tmEnd: d.tmode === 'range' ? d.tmEnd : '',
done: 0
};
if (rem) it.rem = rem;
day.items.push(it);
_calNew = _calNewDraft();
}
save();
_calNoteClose();
_calRenderDay(); _calRenderMonth();
}
function migrateCalendarState() {
  calendarState.greet = calendarState.greet && typeof calendarState.greet === 'object' ? calendarState.greet : {}
  calendarState.days = calendarState.days && typeof calendarState.days === 'object' ? calendarState.days : {}
  calendarState.cfg = calendarState.cfg && typeof calendarState.cfg === 'object' ? calendarState.cfg : {}
  if (!calendarState.firstUse) calendarState.firstUse = calTodayKey()
  const cid = chatState.contacts[0]?.id || ''
  for (const [key, old] of Object.entries(calendarState.days)) {
    if (!old || typeof old !== 'object') {
      calendarState.days[key] = { ta: {}, my: { k: '', e: '', t: '', note: '' }, items: [] }
      continue
    }
    if (!old.ta || typeof old.ta !== 'object') old.ta = {}
    if (!old.my || typeof old.my !== 'object') old.my = { k: '', e: '', t: '', note: '' }
    if (!Array.isArray(old.items)) old.items = []
    if (cid && !old.ta[cid] && old.mood) {
      const mood = CAL_MOODS.find(item => item.t === old.mood) || CAL_MOODS.find(item => item.cat === old.cat)
      if (mood) old.ta[cid] = { k: mood.k, e: mood.e, t: mood.t, note: old.message || old.desc || '', cards: old.quote ? String(old.quote).split(/\s{2,}/).filter(Boolean) : [], at: Date.now() }
    }
    if (!old.my.k && old.myMood) {
      const mood = CAL_MOODS.find(item => item.t === old.myMood)
      if (mood) Object.assign(old.my, { k: mood.k, e: mood.e, t: mood.t })
    }
    if (!old.my.note) old.my.note = old.myMoodNote || old.myMessage || ''
    if (!old.items.length && old.memo) old.items.push({ id: 'legacy' + key.replace(/-/g, ''), kind: 'memo', text: old.memo, tm: '', tmEnd: '', done: 0 })
  }
  save()
}
migrateCalendarState()

export function renderCalendarPage() { return renderCalendarPageInternal() }
function ensureTodayCalendarEntries() {
  const key = calTodayKey()
  const day = calDayOf(key)
  const contacts = chatState.contacts || []
  let changed = false
  for (const contact of contacts) {
    if (!contact?.id || day.ta[contact.id]) continue
    const mood = calPickMood()
    day.ta[contact.id] = {
      k: mood.k,
      e: mood.e,
      t: mood.t,
      note: calLineFor(mood),
      cards: calCardsFor(contact.id),
      at: Date.now(),
    }
    changed = true
  }
  if (changed) save()
}
export function bindCalendarView() {
  ensureTodayCalendarEntries()
  _calBindOnce()
  renderCalendarPageInternal()
}
export function calendarReminderTick() { try { calRemindTick() } catch {} }