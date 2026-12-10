const store = require('../../utils/store')
const bank = require('../../utils/bank')
const sh = require('../../utils/shuffle')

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
    return { barBaseColor: '', barTopColor: '', barTopW: 0, barShrink: 0, barTail: [] }
  }

  // 第几阶（0 起）：0~100% 为第 0 阶，100~200% 为第 1 阶……
  const tier = Math.max(0, Math.ceil(ratio - 1e-9) - 1)
  const frac = Math.min(Math.max(ratio - tier, 0), 1)

  // 从第 3 阶（210% 起）开始出现尾部堆叠，最多 5 层
  const n = tier >= 2 ? Math.min(tier - 1, TAIL_MAX) : 0
  const shrink = n * TAIL_STEP
  const tail = []
  for (let i = 0; i < n; i++) {
    tail.push({ color: BAR_COLORS[(tier - n + i + BAR_TIERS * 2) % BAR_TIERS] })
  }

  const rest = 100 - shrink
  return {
    barBaseColor: tier > 0 ? BAR_COLORS[(tier - 1) % BAR_TIERS] : '',
    barTopColor: BAR_COLORS[tier % BAR_TIERS],
    barTopW: Math.round(frac * rest * 10) / 10,
    barBaseW: rest,
    barShrink: shrink,
    barTail: tail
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
    barBaseColor: '',
    barTopColor: '',
    barTopW: 0,
    barBaseW: 100,
    barShrink: 0,
    barTail: []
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
      barBaseColor: bar.barBaseColor,
      barTopColor: bar.barTopColor,
      barTopW: bar.barTopW,
      barBaseW: bar.barBaseW || 100,
      barShrink: bar.barShrink || 0,
      barTail: bar.barTail || []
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
