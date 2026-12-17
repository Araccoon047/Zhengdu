<script setup>
import { nextTick, onMounted, onUnmounted } from 'vue'
import { bindCalendarView, calendarReminderTick } from '../calendar-reference-engine'

let bound = false
let reminderTimer = null
let firstReminderTimer = null

async function paint() {
  await nextTick()
  if (!bound) {
    bindCalendarView()
    bound = true
  }
}

onMounted(() => {
  paint()
  firstReminderTimer = setTimeout(calendarReminderTick, 2500)
  reminderTimer = setInterval(calendarReminderTick, 30000)
})

onUnmounted(() => {
  clearTimeout(firstReminderTimer)
  clearInterval(reminderTimer)
})
</script>

<template>
  <section class="calendar-reference-page" data-view="calendar">
    <div class="cal-page">
      <div class="cal-head">
        <div class="cal-head-t">
          <span class="cal-en mono">CALENDAR · 一页一天</span>
          <h2>日历</h2>
          <p class="cal-lead">按日子收好每一天的心情与留言，再把行程、备忘、事件一笔笔记在同一天。</p>
        </div>
        <button type="button" class="cal-ico-btn" id="calSetBtn" aria-label="日历设置" title="日历设置">
          <svg viewBox="0 0 24 24" width="17" height="17" style="fill:currentColor;stroke:none" aria-hidden="true"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>
        </button>
      </div>

      <div class="cal-month">
        <button type="button" class="cal-nav" id="calPrev" aria-label="上个月"><svg viewBox="0 0 8 14" aria-hidden="true"><path d="M7 1 1.4 7 7 13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <div class="cal-mtitle" id="calMonthTitle"></div>
        <button type="button" class="cal-nav" id="calNext" aria-label="下个月"><svg viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l5.6 6L1 13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <button type="button" class="cal-backtoday" id="calBackToday" hidden>回到今天</button>
      </div>

      <div class="cal-months" id="calMonths"></div>
      <div class="cal-week"><span>日</span><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span></div>
      <div class="cal-grid" id="calGrid"></div>
      <p class="cal-summary" id="calSummary"></p>
      <div class="cal-daypanel" id="calDayPanel"></div>
    </div>

    <div class="fs-sheet-mask fs-sheet-full" id="calSetMask" hidden>
      <div class="fs-sheet" role="dialog" aria-modal="true" aria-label="日历设置">
        <div class="fs-sheet-bar">
          <div class="fs-sheet-t"><span class="fs-sheet-ti">日历设置</span><span class="fs-sheet-en">CALENDAR</span></div>
          <button type="button" class="fs-sheet-close" id="calSetClose" aria-label="关闭日历设置">×</button>
        </div>
        <div class="fs-sheet-body">
          <p class="sx-pane-lead">这里管理日历留言卡的字卡数量与后缀概率，也会保存到当前浏览器。</p>
          <div class="sx-sec">
            <div class="sx-lb"><span>卡上附几张字卡</span><i id="calCardSum">5 ~ 10 张</i></div>
            <div class="sx-duo">
              <div class="sx-side"><span class="sx-cap">最少</span><div class="sx-step"><button type="button" class="sx-btn" id="calCardLoCut">−</button><span class="sx-num" id="calCardLoShow">5</span><button type="button" class="sx-btn" id="calCardLoAdd">＋</button></div></div>
              <span class="sx-tilde">~</span>
              <div class="sx-side"><span class="sx-cap">最多</span><div class="sx-step"><button type="button" class="sx-btn" id="calCardHiCut">−</button><span class="sx-num" id="calCardHiShow">10</span><button type="button" class="sx-btn" id="calCardHiAdd">＋</button></div></div>
            </div>
            <div class="sx-track"><span id="calCardBar"></span></div>
            <p class="sx-rng">可选 0 ~ 20 张。卡池来自当前联系人的字卡；池子不够时按实际数量给出。</p>
          </div>
          <div class="sx-sec">
            <div class="sx-lb"><span>这么改之后大概长这样</span><i>现掷 · 不发出去</i></div>
            <div class="cal-prev-wrap"><div class="message" id="calSetPrev"></div></div>
            <p class="sx-rng" id="calSetPrevNote"></p>
          </div>
          <div class="sx-sec">
            <div class="sx-lb"><span>每张字卡尾上挂 emoji</span><i id="calEmoSum">60%</i></div>
            <div class="cal-prob"><div class="sx-step"><button type="button" class="sx-btn" id="calEmoCut">−</button><span class="sx-num" id="calEmoShow">60</span><button type="button" class="sx-btn" id="calEmoAdd">＋</button></div><span class="cal-unit">%</span></div>
            <div class="sx-track"><span id="calEmoBar"></span></div>
          </div>
          <div class="sx-sec">
            <div class="sx-lb"><span>每张字卡尾上挂颜文字</span><i id="calKaoSum">50%</i></div>
            <div class="cal-prob"><div class="sx-step"><button type="button" class="sx-btn" id="calKaoCut">−</button><span class="sx-num" id="calKaoShow">50</span><button type="button" class="sx-btn" id="calKaoAdd">＋</button></div><span class="cal-unit">%</span></div>
            <div class="sx-track"><span id="calKaoBar"></span></div>
          </div>
          <div class="sx-sec" id="calRemSec">
            <div class="sx-lb"><span>到点提醒</span><i>行程 · 事件</i></div>
            <div class="cal-rem-row"><span class="cal-rem-k">前台横幅<small>页面看得见时挂一条</small></span><button type="button" class="hub-tg" id="calRemBanner" role="switch" aria-pressed="true"></button></div>
            <div class="cal-rem-row"><span class="cal-rem-k">系统通知<small>切到后台也弹</small></span><button type="button" class="hub-tg" id="calRemSys" role="switch" aria-pressed="true"></button></div>
            <p class="sx-rng" id="calRemPermNote"></p>
            <button type="button" class="cal-permbtn" id="calRemPermBtn" hidden>现在去批准</button>
            <div class="sx-lb" style="margin-top:14px"><span>提醒的人</span><i>谁来开口</i></div>
            <div class="contact-chip-row" id="calRemScope"><button type="button" class="contact-chip active" data-cal-remscope="all">全部联系人</button><button type="button" class="contact-chip" data-cal-remscope="some">部分联系人</button></div>
            <div class="contact-chip-row" id="calRemWho" hidden></div>
            <div class="sx-lb" style="margin-top:14px"><span>TA 的记性</span><i id="calProbSum">80%</i></div>
            <div class="cal-prob"><div class="sx-step"><button type="button" class="sx-btn" id="calProbCut">−</button><span class="sx-num" id="calProbShow">80</span><button type="button" class="sx-btn" id="calProbAdd">＋</button></div><span class="cal-unit">%</span></div>
            <div class="sx-track"><span id="calProbBar"></span></div>
          </div>
        </div>
        <div class="fs-sheet-acts"><button type="button" class="soft-btn" id="calCfgReset">恢复出厂设置</button></div>
      </div>
    </div>

    <div class="fs-sheet-mask fs-sheet-full" id="calNoteMask" hidden>
      <div class="fs-sheet" role="dialog" aria-modal="true" aria-label="记一笔">
        <div class="fs-sheet-bar">
          <div class="fs-sheet-t"><span class="fs-sheet-ti" id="calNoteTitle">记一笔</span><span class="fs-sheet-en">NOTE</span></div>
          <button type="button" class="fs-sheet-close" id="calNoteClose" aria-label="关闭记一笔">×</button>
        </div>
        <div class="fs-sheet-body" id="calNoteBody" data-ta-skip></div>
      </div>
    </div>
  </section>
</template>