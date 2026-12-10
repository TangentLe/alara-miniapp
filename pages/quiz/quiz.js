const store = require('../../utils/store')
const bank = require('../../utils/bank')
const sh = require('../../utils/shuffle')

/** 今日任务进度条：超过 100% 后第二层从左侧叠一层新颜色（拳皇血条） */
function calcBar(done, target) {
  const t = Math.max(target || 0, 1)
  const ratio = done / t
  const first = Math.min(ratio, 1)
  const second = Math.min(Math.max(ratio - 1, 0), 1)
  return {
    barFirst: Math.round(first * 1000) / 10,
    barSecond: Math.round(second * 1000) / 10
  }
}

Page({
  data: {
    mode: 'order',
    modeName: '顺序刷题',
    queue: [],
    idx: 0,
    total: 0,
    q: null,
    opts: [],
    states: {},
    selected: [],
    submitted: false,
    correct: false,
    answerText: '',
    multi: false,
    finished: false,
    rate: 0,
    statusBar: 20,
    bodyH: 0,
    bodyPx: 0,
    scrollTop: 0,
    footerH: 74,
    stat: { right: 0, wrong: 0 },
    answered: 0,
    todayRemain: 0,
    showGlobal: true,
    // 今日任务进度
    todayDone: 0,
    todayTarget: 0,
    barFirst: 0,
    barSecond: 0
  },

  onLoad(query) {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    this.setData({ statusBar: info.statusBarHeight || 20 })
    const mode = query.mode || 'order'
    let queue = []
    let idx = 0

    if (mode === 'order') {
      // 全量顺序队列；已做过的题（含随机模式刷过的）在 load 里跳过
      queue = bank.buildQueue('order')
      const pos = store.getPosition()
      idx = Math.min(pos.order || 0, queue.length - 1)
    } else if (mode === 'random') {
      queue = bank.buildQueue('random')
    } else if (mode === 'wrong') {
      const w = store.getWrong()
      queue = Object.keys(w).sort((a, b) => (w[b].c || 0) - (w[a].c || 0))
      if (!queue.length) {
        wx.showToast({ title: '暂无错题', icon: 'none' })
      }
    }

    const modeName = { order: '顺序刷题', random: '随机刷题', wrong: '错题重做' }[mode] || '刷题'

    this.setData({ mode, modeName, queue, total: queue.length, showGlobal: mode !== 'wrong' }, () => {
      this.refreshToday()
      if (!queue.length) {
        this.setData({ finished: true, rate: 0 })
        return
      }
      this.load(idx)
    })
  },

  onReady() {
    this.measure()
  },

  /** 算出做题区高度：窗口高度 - 顶栏高度 - 悬浮操作条高度 */
  measure() {
    const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    const q = wx.createSelectorQuery().in(this)
    q.select('.navbar').boundingClientRect()
    q.select('.footer').boundingClientRect()
    q.exec(res => {
      const nav = res[0]
      const foot = res[1]
      if (!nav || !nav.height) return
      const fh = foot && foot.height ? Math.round(foot.height) : 79
      const bodyPx = Math.max(120, Math.round(win.windowHeight - nav.height - fh))
      this.setData({
        footerH: fh,
        bodyPx: bodyPx,
        bodyH: Math.max(0, bodyPx - 48)
      })
    })
  },

  /** 今日应刷/已刷 -> 进度条 */
  refreshToday() {
    const s = store.getStats(bank.TOTAL)
    const bar = calcBar(s.todayDone, s.todayTarget)
    this.setData({
      answered: s.answered,
      todayDone: s.todayDone,
      todayTarget: s.todayTarget,
      todayRemain: Math.max(s.todayTarget - s.todayDone, 0),
      barFirst: bar.barFirst,
      barSecond: bar.barSecond
    })
  },

  answeredBefore(id) {
    const p = store.getProgress()
    return !!(p[id] && p[id].s)
  },

  load(i) {
    const { queue, mode, total } = this.data
    let idx = i
    // 顺序模式：跳过已经做过的题（包括随机模式刷过的）
    if (mode === 'order') {
      while (idx < total && this.answeredBefore(queue[idx])) idx++
    }
    if (idx >= total) {
      this.finish()
      return
    }
    // 跳过已做题后同步断点，保证下次从中断处继续
    if (mode === 'order' && idx !== i) store.setPosition({ order: idx })
    const q = bank.byId(queue[idx])
    if (!q) {
      this.load(idx + 1)
      return
    }
    const opts = sh.makeOptions(q)
    this.setData({
      idx,
      q,
      opts,
      scrollTop: 0,   // 换题回到顶部
      states: {},
      selected: [],
      submitted: false,
      correct: false,
      answerText: '',
      multi: q.type === 'multi'
    })
  },

  onChoose(e) {
    const k = e.detail.k
    const { submitted, multi, selected, q, opts } = this.data
    if (submitted) return

    if (!multi) {
      const ok = sh.judge(q, opts, [k])
      this.finishAnswer([k], ok)
      return
    }

    const next = selected.indexOf(k) >= 0
      ? selected.filter(x => x !== k)
      : selected.concat(k)
    const states = {}
    next.forEach(x => { states[x] = 'sel' })
    this.setData({ selected: next, states })
  },

  /** 多选题：一键全选 */
  onSelectAll() {
    const { submitted, multi, opts } = this.data
    if (submitted || !multi) return
    const all = opts.map(o => o.k)
    const states = {}
    all.forEach(k => { states[k] = 'sel' })
    this.setData({ selected: all, states })
  },

  onConfirm() {
    const { submitted, selected, q, opts } = this.data
    if (submitted || !selected.length) return
    const ok = sh.judge(q, opts, selected)
    this.finishAnswer(selected, ok)
  },

  finishAnswer(selected, ok) {
    const { q, opts, mode } = this.data

    const states = {}
    const answerKeys = q.ans.map(a => {
      const found = opts.find(o => o.origin === a)
      return found ? found.k : null
    }).filter(Boolean)

    answerKeys.forEach(k => { states[k] = 'right' })
    const answerText = answerKeys.slice().sort().join('、')
    if (!ok) {
      selected.forEach(k => {
        if (answerKeys.indexOf(k) < 0) states[k] = 'wrong'
      })
    }

    store.markAnswer(q.id, ok)
    if (!ok) store.addWrong(q.id, mode === 'wrong' ? 'quiz' : mode)

    const stat = {
      right: this.data.stat.right + (ok ? 1 : 0),
      wrong: this.data.stat.wrong + (ok ? 0 : 1)
    }

    this.setData({ states, answerText, submitted: true, correct: ok, selected, stat })
    this.refreshToday()

    if (ok) {
      setTimeout(() => this.next(), 260)
    }
  },

  next() {
    const i = this.data.idx + 1
    if (this.data.mode === 'order') store.setPosition({ order: i })
    if (i >= this.data.total) {
      this.finish()
      return
    }
    this.load(i)
  },

  finish() {
    const t = this.data.total
    const rate = t ? Math.round((this.data.stat.right / t) * 100) : 0
    this.setData({ finished: true, rate })
  },

  restart() {
    if (this.data.mode === 'order') store.setPosition({ order: 0 })
    this.setData({ finished: false, stat: { right: 0, wrong: 0 } })
    this.load(0)
  },

  goHome() {
    wx.switchTab({ url: '/pages/index/index' })
  },

  back() {
    if (this.data.finished) {
      wx.switchTab({ url: '/pages/index/index' })
      return
    }
    wx.showModal({
      title: '退出刷题',
      content: '本轮进度已保存，确定退出吗？',
      confirmText: '退出',
      success: r => { if (r.confirm) wx.navigateBack() }
    })
  }
})
