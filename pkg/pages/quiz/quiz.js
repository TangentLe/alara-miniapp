const navbar = require('../../../utils/navbar')
const theme = require('../../../utils/theme')
const store = require('../../../utils/store')
const bank = require('../../../utils/bank')
const sh = require('../../../utils/shuffle')
const highlights = require('./highlights')
const poster = require('../../../utils/question-poster')

/** 今日任务进度条：左侧正常填充，右侧尾部按完成轮次堆叠「)」弧线 */
// 首阶与主按钮同色，其余九阶取手册辅助色的浅色，保留多轮堆叠的区分度。
const BAR_COLORS = [
  'var(--brand)', // 天坛蓝
  '#E9AE40', // 金橙
  '#8FC6B4', // 青绿
  '#D77C78', // 珊瑚红
  '#CA8AB6', // 玫紫
  '#6794B8', // 辅助蓝
  '#EDCA40', // 金黄
  '#E8B2D0', // 粉色
  '#A1C15E', // 草绿
  '#7DACA3'  // 松绿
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
    darkMode: theme.isDark(),
    mode: 'order',
    modeName: '顺序刷题',
    queue: [],
    idx: 0,
    total: 0,
    q: null,
    opts: [],
    comparison: null,
    states: {},
    selected: [],
    submitted: false,
    correct: false,
    answerText: '',
    multi: false,
    finished: false,
    rate: 0,
    nav: navbar.metrics(),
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
    makingPoster: false,
    posterPath: '',
    posterRatio: 1,
    anim: '',
    dragX: 0,
    dragging: false,
    sidePane: null,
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
    banner: null
  },

  onShow() { theme.sync(this) },

  onLoad(query) {
    this.setData({ nav: navbar.metrics() })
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

  toggleTheme: theme.toggle,

  onResize(event) {
    this._winW = null
    if (this._live) this._live.comparison = null
    this._sx = this._side = null
    this._dragging = false
    clearTimeout(this._turnTimer)
    this._settling = false
    this.setData({
      nav: navbar.metrics(event && event.size),
      comparison: null,
      dragging: false, dragX: 0, sidePane: null
    }, () => this.measure())
  },

  onUnload() {
    this._posterTask = null
    this._measurement = (this._measurement || 0) + 1
    clearTimeout(this._turnTimer)
    clearTimeout(this._nextTimer)
  },

  onReady() {
    this.measure()
  },

  /** 算出做题区高度：窗口高度 - 顶栏高度 - 悬浮操作条高度 */
  measure() {
    const version = this._measurement = (this._measurement || 0) + 1
    if (this.data.nav.landscape) return
    const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    const q = wx.createSelectorQuery().in(this)
    q.select('.navbar').boundingClientRect()
    q.select('.footer').boundingClientRect()
    q.exec(res => {
      if (version !== this._measurement || this.data.nav.landscape) return
      const nav = res[0]
      const foot = res[1]
      if (!nav || !nav.height) return
      const fh = foot && foot.height ? Math.round(foot.height) : 79
      const bodyPx = Math.max(120, Math.round(win.windowHeight - nav.height - fh))
      this.setData({
        footerH: fh,
        bodyPx: bodyPx,
        bodyH: Math.max(0, bodyPx - 48)
      }, () => this.fitWrongAnswer())
    })
  },

  // 解析和“下一题”渲染后再量。用内容自身的高度，避免已有滚动量影响判断。
  fitWrongAnswer() {
    const { q, banner, nav, bodyPx, opts, states, comparison } = this.data
    if (!bodyPx || nav.landscape || comparison || !q || q.type !== 'single' ||
        !banner || banner.type !== 'bad') return
    const version = this._measurement
    const query = wx.createSelectorQuery().in(this)
    query.select('.stage').boundingClientRect()
    query.select('.footer').boundingClientRect()
    query.select('#answer-content').boundingClientRect()
    query.select('#answer-end').boundingClientRect()
    query.exec(([stage, footer, content, end]) => {
      if (version !== this._measurement || nav !== this.data.nav || banner !== this.data.banner ||
          this.data.finished || !stage || !footer || !content || !end) return
      const room = Math.min(stage.height, footer.top - stage.top)
      if (room <= 0 || end.top - content.top <= room + 1) return
      const wrong = opts.find(o => states[o.k] === 'wrong')
      const right = opts.find(o => states[o.k] === 'right')
      // 保留洗牌后的字母和整份 opts，仅改变当前竖屏题卡的显示。
      if (wrong && right) {
        this.setData({ comparison: { opts: [wrong, right], room, avail: Math.max(0, room - 48) } })
      }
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

  load(i, anim, force, extra) {
    const { queue, mode, total } = this.data
    this._live = null
    clearTimeout(this._nextTimer)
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
    const next = {
      reviewing: false,
      viewPos: this.data.history.length,
      idx,
      liveIdx: idx,
      q,
      opts,
      scrollTop: this.nextScrollTop(),   // 换题回到顶部
      states: {},
      selected: [],
      submitted: false,
      correct: false,
      answerText: '',
      banner: null,
      comparison: null,
      multi: q.type === 'multi',
      dragX: 0,
      sidePane: null
    }
    this.setData(Object.assign(next, extra || {}), () => { if (anim) this.setData({ anim }) })
  },

  /** scroll-view 的 scroll-top 需要用细微变化触发（0 → 1 → 0） */
  nextScrollTop() {
    this._st = this._st === 1 ? 0 : 1
    return this._st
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

    const canHighlight = mode === 'order' || mode === 'random' || mode === 'wrong'
    const highlight = canHighlight && !ok ? highlights[q.id] || '' : ''
    this.setData({
      states, answerText, submitted: true, correct: ok, selected, stat,
      scrollTop: highlight ? this.nextScrollTop() : this.data.scrollTop,
      banner: ok
        ? { type: 'ok', title: '回答正确' }
        : { type: 'bad', title: '回答错误', sub: '正确答案：' + answerText, exp: q.exp || '', highlight },
      history: history, viewPos: history.length, reviewing: false
    }, () => this.fitWrongAnswer())
    this.refreshToday()

    if (ok) {
      this._nextTimer = setTimeout(() => this.next(), 260)
    }
  },

  onTouchStart(e) {
    const t = e.touches && e.touches[0]
    if (!t || this._settling || (this.data.correct && !this.data.reviewing)) return
    this._sx = t.clientX
    this._sy = t.clientY
    this._dragging = false
    if (!this._winW) {
      const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
      this._winW = info.windowWidth || 375
    }
  },

  /** 往某个方向滑时，旁边应该露出哪道题 */
  sideTarget(dir) {
    const d = this.data
    if (d.mode === 'wrong' || !d.queue.length) return null
    const snapPane = (h, idx) => ({
      dir, kind: 'snap', idx,
      q: h.q, opts: h.opts, states: h.states, submitted: true,
      banner: null,
      multi: h.q.type === 'multi'
    })
    if (dir === 'prev') {
      const i = (d.reviewing ? d.viewPos : d.history.length) - 1
      const h = d.history[i]
      return h ? snapPane(h, i) : null
    }
    if (!d.reviewing) return null
    const i = d.viewPos + 1
    if (d.history[i]) return snapPane(d.history[i], i)
    // 拖动预览和松手后的主面板必须共用同一份选项、勾选和解析。
    const live = this._live
    return live ? Object.assign({ dir, kind: 'live' }, live) : null
  },

  /** 跟手：左右滑动时当前题跟着手指走，旁边露出上一题 / 下一题 */
  onTouchMove(e) {
    const t = e.touches && e.touches[0]
    if (!t || this._sx == null) return
    const dx = t.clientX - this._sx
    const dy = t.clientY - this._sy
    if (!this._dragging) {
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        this._dragging = true
        this.setData({ dragging: true, anim: '' })
      } else {
        return
      }
    }
    const dir = dx > 0 ? 'prev' : 'next'
    if (!this._side || this._side.dir !== dir) {
      this._side = this.sideTarget(dir)
      this.setData({ sidePane: this._side })
    }
    const w = this._winW || 375
    const move = this._side ? Math.max(-w, Math.min(w, dx)) : dx * 0.2
    this.setData({ dragX: move })
  },

  onTouchEnd(e) {
    const t = e.changedTouches && e.changedTouches[0]
    if (!t || this._sx == null) return
    const dx = t.clientX - this._sx
    const dy = t.clientY - this._sy
    this._sx = null
    if (!this._dragging) return
    this._dragging = false
    const side = this._side
    this._side = null
    const horizontal = Math.abs(dx) > Math.abs(dy) * 1.5
    const hit = side && horizontal && Math.abs(dx) > 70

    if (!hit) {
      this.setData({ dragging: false, dragX: 0, sidePane: null })
      return
    }
    // 先滑出，再切换内容，形成完整翻页
    const w = this._winW || 375
    const out = dx > 0 ? w : -w
    this._settling = true
    this.setData({ dragging: false, dragX: out })
    this._turnTimer = setTimeout(() => {
      // 阶段1：侧边题此刻铺满屏幕，先让主体在背后换成目标题（视觉不变，避免闪回旧题）
      const keep = { dragging: true, dragX: out, sidePane: this.data.sidePane }
      if (side.dir === 'prev') this.showSnapshot(side.idx, keep)
      else if (side.kind === 'snap') this.showSnapshot(side.idx, keep)
      else this.backToLive(keep)
      // 阶段2：主体已渲染成新题，撤掉侧边题并把主体瞬移回 0（此时无过渡，不会回弹）
      this._turnTimer = setTimeout(() => {
        this.setData({ dragX: 0, sidePane: null })
        this._turnTimer = setTimeout(() => {
          this.setData({ dragging: false })
          this._settling = false
        }, 40)
      }, 120)
    }, 240)
  },

  /** 答题卡：按分类+题型分组列出队列 */
  onOpenSheet() {
    const { queue, idx } = this.data
    const prog = store.getProgress()
    // 与页面顶部一致：按「部分 · 题型」分组，编号用题目本身的题号（每个部分各自从 1 开始）
    const ORDER = [
      ['基础知识', 'single'], ['基础知识', 'multi'],
      ['法律法规', 'single'], ['法律法规', 'multi'],
      ['专业实务', 'single'], ['专业实务', 'multi'],
      ['图片题', 'single'], ['图片题', 'multi']
    ]
    const buckets = {}
    let done = 0, right = 0, wrong = 0
    queue.forEach((id, i) => {
      const q = bank.byId(id)
      if (!q) return
      const key = q.cat + '|' + q.type
      ;(buckets[key] = buckets[key] || []).push({ i, q })
      const s = prog[id] ? prog[id].s : 0
      if (s === 1) { done++; right++ } else if (s === 2) { done++; wrong++ }
    })

    const cells = []
    ORDER.forEach(([cat, type], gi) => {
      const list = buckets[cat + '|' + type]
      if (!list || !list.length) return
      list.sort((a, b) => a.q.num - b.q.num)
      cells.push({ kind: 'head', label: cat + ' · ' + (type === 'single' ? '单选' : '多选'), key: 'h' + gi })
      list.forEach(({ i, q }) => {
        const s = prog[q.id] ? prog[q.id].s : 0
        cells.push({ kind: 'cell', i, n: q.num, s, cur: i === idx, key: 'c' + i })
      })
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

  makePoster() {
    const card = poster.content(this.data)
    if (!card || this._settling || this.data.dragging || this.data.makingPoster || this.data.posterPath) return
    this._posterTask = card
    this.setData({ makingPoster: true }, () => {
      if (this._posterTask !== card) return
      wx.createSelectorQuery().in(this).select('#question-poster').fields({ node: true }).exec(async result => {
        if (this._posterTask !== card) return
        try {
          const canvas = result[0].node
          const path = await poster.generate(canvas, card)
          if (this._posterTask !== card) return
          this.setData({ makingPoster: false, posterPath: path, posterRatio: canvas.height / canvas.width })
        } catch (err) {
          if (this._posterTask !== card) return
          this.closePoster()
          wx.showToast({ title: '图片生成失败，请重试', icon: 'none' })
        }
      })
    })
  },

  closePoster() {
    this._posterTask = null
    this.setData({ makingPoster: false, posterPath: '' })
  },

  previewPoster() {
    const path = this.data.posterPath
    if (path) wx.previewImage({ current: path, urls: [path] })
  },

  forwardPoster() {
    const path = this.data.posterPath
    if (!path) return
    if (!wx.showShareImageMenu) return this.previewPoster()
    wx.showShareImageMenu({
      path,
      fail: err => {
        if (!/cancel/i.test(err.errMsg)) this.previewPoster()
      }
    })
  },

  savePoster() {
    const filePath = this.data.posterPath
    if (!filePath || this._savingPoster) return
    this._savingPoster = true
    wx.saveImageToPhotosAlbum({
      filePath,
      success: () => wx.showToast({ title: '已保存到相册', icon: 'success' }),
      fail: err => {
        if (/cancel/i.test(err.errMsg)) return
        if (!/auth deny|auth denied|authorize|permission/i.test(err.errMsg)) {
          wx.showToast({ title: '保存失败，请重试', icon: 'none' })
          return
        }
        wx.showModal({
          title: '需要相册权限',
          content: '请在设置中允许保存到相册，然后再次点击保存。',
          confirmText: '去设置',
          confirmColor: theme.modal.confirm,
          success: res => { if (res.confirm) wx.openSetting({}) }
        })
      },
      complete: () => { this._savingPoster = false }
    })
  },

  /** 回看第 pos 道做过的题 */
  showSnapshot(pos, extra) {
    const h = this.data.history[pos]
    if (!h) return
    // 首次进入回看时，把当前题的现场（含选项顺序）存起来，回来时原样恢复
    if (!this.data.reviewing) {
      const d = this.data
      this._live = {
        idx: d.idx, q: d.q, opts: d.opts, states: d.states, comparison: d.comparison,
        selected: d.selected, submitted: d.submitted, correct: d.correct,
        answerText: d.answerText, banner: d.banner, multi: d.multi
      }
    }
    this.setData(Object.assign({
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
      banner: null,
      comparison: null,
      multi: h.q.type === 'multi',
      dragX: 0, sidePane: null,
      scrollTop: this.nextScrollTop(),
      anim: ''
    }, extra || {}))
  },

  /** 回到当前正在做的题：恢复进入回看前的现场，选项顺序保持原样 */
  backToLive(extra) {
    const live = this._live
    if (!live) return
    this.setData(Object.assign({}, live, {
      reviewing: false,
      viewPos: this.data.history.length,
      anim: '',
      dragX: 0,
      sidePane: null,
      scrollTop: this.nextScrollTop()
    }, extra || {}), () => this.fitWrongAnswer())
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
    wx.reLaunch({ url: '/pages/index/index' })
  },

  back() {
    if (this.data.finished) {
      wx.reLaunch({ url: '/pages/index/index' })
      return
    }
    wx.showModal({
      confirmColor: theme.modal.confirm,
      title: '退出刷题',
      content: '本轮进度已保存，确定退出吗？',
      confirmText: '退出',
      success: r => { if (r.confirm) wx.navigateBack() }
    })
  }
})
