const store = require('../../../utils/store')
const bank = require('../../../utils/bank')
const sh = require('../../../utils/shuffle')

/** 今日任务进度条：左侧正常填充，右侧尾部按完成轮次堆叠「)」弧线 */
const BAR_COLORS = [
  '#2B6BE4', // 蓝
  '#E8A33D', // 橙
  '#12A150', // 绿
  '#E5484D', // 红
  '#7B61FF', // 紫
  '#00A3B5', // 青
  '#D4A017', // 金
  '#D6409F', // 洋红
  '#0E7C86', // 深青
  '#3B4A6B'  // 藏蓝
]
const BAR_TIERS = BAR_COLORS.length
const TAIL_STEP = 2       // 每层尾部占 2%
const TAIL_MAX = 5        // 最多堆 5 层，占 10%

function calcBar(done, target) {
  const t = Math.max(target || 0, 1)
  const ratio = Math.max(done, 0) / t
  if (ratio <= 0) {
    return { barLayers: [], barTopColor: '', barTopW: 0 }
  }

  // 第几阶（0 起）：0~100% 为第 0 阶，100~200% 为第 1 阶……
  const tier = Math.max(0, Math.ceil(ratio - 1e-9) - 1)
  const frac = Math.min(Math.max(ratio - tier, 0), 1)

  // 从第 3 阶（210% 起）开始出现右侧内缩堆叠；最多 6 层，总内缩不超过 10%
  const n = tier >= 2 ? Math.min(tier, 6) : 0
  // 每层内缩，且纯色进度条再比最窄那层少一档，
  // 保证上一层的右端始终露出来、不会被当前进度完全盖住
  const step = n > 0 ? Math.min(2, 10 / n) : 0
  const layers = []
  for (let k = 0; k < n; k++) {
    layers.push({
      w: Math.round((100 - k * step) * 10) / 10,
      c: BAR_COLORS[(tier - n + k + BAR_TIERS * 2) % BAR_TIERS]
    })
  }
  const inner = n ? 100 - n * step : 100

  return {
    barLayers: layers,
    barTopColor: BAR_COLORS[tier % BAR_TIERS],
    barTopW: Math.round(frac * inner * 10) / 10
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
    todayOver: 0,
    todayDoneAll: false,
    showGlobal: true,
    // 今日任务进度
    todayDone: 0,
    todayTarget: 0,
    history: [],
    viewPos: 0,
    reviewing: false,
    anim: '',
    dragX: 0,
    dragging: false,
    liveIdx: 0,
    barLayers: [],
    barTopColor: '',
    barTopW: 0,
    sheetOpen: false,
    sheetCells: [],
    sheetDone: 0,
    sheetRight: 0,
    sheetWrong: 0,
    sheetView: '',
    banner: null,
    celebrate: false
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
      const byId = pos.id ? queue.indexOf(pos.id) : -1
      idx = byId >= 0 ? byId : Math.min(pos.order || 0, queue.length - 1)
    } else if (mode === 'random') {
      queue = bank.buildQueue('random')
    } else if (mode === 'fav') {
      // 收藏刷题：只刷收藏过的题，按题库顺序
      const favs = store.getFavs()
      queue = bank.buildQueue('order').filter(id => favs[id])
      if (!queue.length) {
        wx.showToast({ title: '暂无收藏', icon: 'none' })
      }
    } else if (mode === 'wrong') {
      const w = store.getWrong()
      queue = Object.keys(w).sort((a, b) => (w[b].c || 0) - (w[a].c || 0))
      if (!queue.length) {
        wx.showToast({ title: '暂无错题', icon: 'none' })
      }
    }

    const modeName = { order: '顺序刷题', random: '随机刷题', wrong: '错题重做', fav: '收藏刷题' }[mode] || '刷题'

    this.setData({ mode, modeName, queue, total: queue.length, showGlobal: mode !== 'wrong' && mode !== 'fav' }, () => {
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
      todayOver: Math.max(s.todayDone - s.todayTarget, 0),
      todayDoneAll: s.todayTarget > 0 && s.todayDone >= s.todayTarget,
      barLayers: bar.barLayers || [],
      barTopColor: bar.barTopColor,
      barTopW: bar.barTopW
    })
  },

  answeredBefore(id) {
    const p = store.getProgress()
    return !!(p[id] && p[id].s)
  },

  load(i, anim, force) {
    const { queue, mode, total } = this.data
    let idx = i
    // 顺序模式：跳过已经做过的题（包括随机模式刷过的）；答题卡跳转时 force 不做跳过
    if (mode === 'order' && !force) {
      while (idx < total && this.answeredBefore(queue[idx])) idx++
    }
    if (idx >= total) {
      this.finish()
      return
    }
    // 跳过已做题后同步断点，保证下次从中断处继续
    if (mode === 'order' && idx !== i) store.setPosition({ order: idx, id: queue[idx] })
    const q = bank.byId(queue[idx])
    if (!q) {
      this.load(idx + 1)
      return
    }
    const opts = sh.makeOptions(q)
    this.setData({
      idx,
      liveIdx: idx,
      q,
      opts,
      scrollTop: 0,   // 换题回到顶部
      states: {},
      selected: [],
      submitted: false,
      correct: false,
      answerText: '',
      banner: null,
      celebrate: false,
      multi: q.type === 'multi'
    }, () => { if (anim) this.setData({ anim }) })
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

    // 记入回顾栈（供右滑回看）
    const snapshot = {
      idx: this.data.idx, q: q, opts: opts,
      states: states, selected: selected, correct: ok,
      answerText: answerText, submitted: true
    }
    const history = (this.data.history || []).slice(0, this.data.viewPos)
    history.push(snapshot)

    this.setData({
      states, answerText, submitted: true, correct: ok, selected, stat,
      banner: ok
        ? { type: 'ok', title: '回答正确' }
        : { type: 'bad', title: '回答错误', sub: '正确答案：' + answerText },
      celebrate: ok && q.type === 'single',
      history: history, viewPos: history.length, reviewing: false
    })
    this.refreshToday()

    if (ok) {
      // 单选答对留出时间看烟花，其余快速进入下一题
      const delay = q.type === 'single' ? 900 : 300
      setTimeout(() => this.next(), delay)
    }
  },

  onTouchStart(e) {
    const t = e.touches && e.touches[0]
    if (!t) return
    this._sx = t.clientX
    this._sy = t.clientY
    this._dragging = false
  },

  /** 跟手：右滑时内容跟着手指走 */
  onTouchMove(e) {
    const t = e.touches && e.touches[0]
    if (!t || this._sx == null) return
    const dx = t.clientX - this._sx
    const dy = t.clientY - this._sy
    if (!this._dragging) {
      if (dx > 12 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        this._dragging = true
        this.setData({ dragging: true, anim: '' })
      } else {
        return
      }
    }
    // 阻尼：最多跟随 140px
    const move = Math.min(dx * 0.85, 140)
    this.setData({ dragX: move > 0 ? move : 0 })
  },

  onTouchEnd(e) {
    const t = e.changedTouches && e.changedTouches[0]
    if (!t || this._sx == null) return
    const dx = t.clientX - this._sx
    const dy = t.clientY - this._sy
    this._sx = null
    if (this._dragging) {
      this._dragging = false
      this.setData({ dragging: false, dragX: 0 })
      // 向右滑：返回上一题（要求横向位移明显大于纵向，避免和竖向滚动冲突）
      if (dx > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) this.prevQuestion()
    }
  },

  /** 答题卡：按分类+题型分组列出队列 */
  onOpenSheet() {
    const { queue, idx } = this.data
    const prog = store.getProgress()
    const cells = []
    let lastGroup = ''
    let done = 0, right = 0, wrong = 0
    queue.forEach((id, i) => {
      const q = bank.byId(id)
      if (!q) return
      const group = q.cat + ' · ' + (q.type === 'single' ? '单选' : '多选')
      if (group !== lastGroup) {
        cells.push({ kind: 'head', label: group, key: 'h' + i })
        lastGroup = group
      }
      const rec = prog[id]
      const s = rec ? rec.s : 0
      if (s === 1) { done++; right++ }
      else if (s === 2) { done++; wrong++ }
      cells.push({ kind: 'cell', i, n: i + 1, s, cur: i === idx, key: 'c' + i })
    })
    this.setData({ sheetOpen: true, sheetCells: cells, sheetDone: done, sheetRight: right, sheetWrong: wrong, sheetView: 'c' + idx })
  },

  onCloseSheet() {
    this.setData({ sheetOpen: false })
  },

  /** 点答题卡里的题号直接跳题 */
  onSheetTap(e) {
    const i = e.currentTarget.dataset.i
    if (i === undefined || i === null) return
    this.setData({ sheetOpen: false })
    this.load(i, null, true)
  },

  noop() {},

  /** 回看上一道做过的题 */
  prevQuestion() {
    if (this.data.mode === 'wrong') return
    const pos = this.data.viewPos
    if (pos <= 0) {
      wx.showToast({ title: '已经是第一题了', icon: 'none' })
      return
    }
    this.showSnapshot(pos - 1)
  },

  showSnapshot(pos) {
    const h = this.data.history[pos]
    if (!h) return
    this.setData({ anim: '' })
    this.setData({
      viewPos: pos,
      reviewing: true,
      idx: h.idx,
      q: h.q,
      opts: h.opts,
      states: h.states,
      selected: h.selected,
      correct: h.correct,
      answerText: h.answerText,
      submitted: true,
      banner: { type: 'review', title: '回看', sub: '已作答 · 右滑继续往前' },
      celebrate: false,
      multi: h.q.type === 'multi',
      scrollTop: 0
    }, () => this.setData({ anim: 'slide-back' }))
  },

  /** 回看模式下点按钮：直接回到当前正在做的题 */
  backToLive() {
    this.setData({ reviewing: false, viewPos: this.data.history.length, anim: '' })
    this.load(this.data.liveIdx, 'slide-fwd')
  },

  next() {
    const i = this.data.idx + 1
    if (this.data.mode === 'order') store.setPosition({ order: i, id: this.data.queue[i] })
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
    if (this.data.mode === 'order') store.setPosition({ order: 0, id: this.data.queue[0] })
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
