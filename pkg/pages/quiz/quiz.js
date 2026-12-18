const navbar = require('../../../utils/navbar')
const theme = require('../../../utils/theme')
const store = require('../../../utils/store')
const bank = require('../../../utils/bank')
const sh = require('../../../utils/shuffle')
const highlights = require('./highlights')
const preview = require('../../../utils/poster-preview')
const poster = require('../../../utils/question-poster')
const review = require('../../../utils/wrong-review')

const { calcBar } = require('../../../utils/quiz-bar')

// 一轮覆盖全部题。顺序刷题进入时确定本轮，最后一题提交后仍先展示小结。
function orderRound(queue) {
  const goal = store.getRounds()
  if (goal === 1) return 1
  const progress = store.getProgress()
  let round = goal
  for (const id of queue) {
    round = Math.min(round, store.attempts(progress[id]) + 1)
    if (round === 1) break
  }
  return round
}

Page({
  data: {
    darkMode: theme.isDark(),
    mode: 'order',
    modeName: '顺序刷题',
    fromWrongList: false,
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
    wrongMore: 0,
    nextDue: '',
    nav: navbar.quizMetrics(),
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
    ...preview.data,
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

  onShow() {
    theme.sync(this)
    if (this.data.mode === 'wrong' && this._wrongDay && this._wrongDay !== store.dayKey(new Date())) {
      this.startWrong()
    }
  },

  onLoad(query) {
    this.setData({ nav: navbar.quizMetrics() })
    const mode = query.mode || 'order'
    let queue = []
    let idx = 0
    this._wrongSeen = null

    if (mode === 'order') {
      // 全量顺序队列；已做过的题（含随机模式刷过的）在 load 里跳过
      queue = bank.buildQueue('order')
      const pos = store.getPosition()
      const byId = pos.id ? queue.indexOf(pos.id) : -1
      this._orderRound = orderRound(queue)
      // 首轮结束的断点可能仍指向最后一题，后续轮次从本轮首道未答题续做。
      if (this._orderRound === 1) idx = byId >= 0 ? byId : Math.min(pos.order || 0, queue.length - 1)
    } else if (mode === 'search') {
      queue = bank.all().filter(q => q.id === query.id).map(q => q.id)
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
      return this.startWrong()
    }

    const fromWrongList = mode === 'search' && query.from === 'wronglist'
    const modeName = fromWrongList ? '错题练习' : { order: '顺序刷题', random: '随机刷题', fav: '收藏刷题', search: '搜索练习' }[mode] || '刷题'

    this.setData({ mode, modeName, fromWrongList, queue, total: queue.length, showGlobal: mode === 'order' || mode === 'random' }, () => {
      this.refreshToday()
      if (!queue.length) {
        this.setData({ finished: true, rate: 0 })
        return
      }
      this.load(idx)
    })
  },

  startWrong() {
    clearTimeout(this._nextTimer)
    clearTimeout(this._turnTimer)
    this._settling = false
    const current = review.todayPlan()
    const queue = current.queue
    this._wrongDay = current.today
    this._wrongDone = current.done
    this._wrongSeen = new Set(queue)
    if (!queue.length && !current.nextDue && !current.due.length) {
      wx.showToast({ title: '暂无错题', icon: 'none' })
    }
    this.setData({
      mode: 'wrong', modeName: '错题重做', showGlobal: false, fromWrongList: false,
      queue, total: queue.length, idx: 0, finished: !queue.length, rate: 0,
      stat: { right: 0, wrong: 0 }, history: [], viewPos: 0, reviewing: false,
      submitted: false, sheetOpen: false, dragging: false, sidePane: null, q: null,
      wrongMore: queue.length ? 0 : Math.min(current.due.length, review.MORE_LIMIT),
      nextDue: current.nextDue
    }, () => {
      this.refreshToday()
      if (queue.length) this.load(0)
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
      nav: navbar.quizMetrics(event && event.size),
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
    const { mode, total, stat } = this.data
    // 错题重做独立计数。重新进入保留当日已通过数，本轮每提交一道扣一题。
    const base = this._wrongDone || 0
    const s = mode === 'wrong'
      ? { answered: stat.right + stat.wrong, todayDone: base + stat.right + stat.wrong, todayTarget: base + total }
      : store.getStats(bank.TOTAL, store.getRounds())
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

  // 预览和正式切题共用选题规则。拖动时不写入断点，也不改动当前题。
  prepareQuestion(i, force) {
    const { queue, mode, total } = this.data
    const progress = mode === 'order' && !force ? store.getProgress() : null
    // 从答题卡跳题后，自动绕回本轮漏答的题，已提交的题不重复计数。
    const answered = mode === 'wrong' && !force ? new Set(this.data.history.map(h => h.idx)) : null
    const wrap = answered || (progress && this._orderRound > 1)
    const end = wrap ? i + total : total
    for (let pos = i; pos < end; pos++) {
      const idx = wrap ? pos % total : pos
      if (answered && answered.has(idx)) continue
      const id = queue[idx]
      if (progress && store.attempts(progress[id]) >= (this._orderRound || 1)) continue
      const q = bank.byId(id)
      if (q) return { idx, q, opts: sh.makeOptions(q) }
    }
    return null
  },

  load(i, anim, force) {
    const target = this.prepareQuestion(i, force)
    if (target && this.data.mode === 'order' && target.idx !== i) {
      store.setPosition({ order: target.idx, id: target.q.id })
    }
    this.showQuestion(target, anim)
  },

  showQuestion(target, anim, extra) {
    this._live = null
    clearTimeout(this._nextTimer)
    if (!target) {
      this.finish()
      return
    }
    const { idx, q, opts } = target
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
    const { submitted, multi, selected, q, opts } = this.data
    if (submitted) return
    const next = sh.nextSelection(q, opts, selected, e.detail)
    if (!next) return

    if (!multi) {
      const ok = sh.judge(q, opts, next)
      this.finishAnswer(next, ok)
      return
    }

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
    // 错题重做按艾宾浩斯排期：答对进阶、答错归零；普通刷题答错当天即进入复习队列。
    if (mode === 'wrong') review.mark(q.id, ok ? 'review-right' : 'review-wrong')
    else if (!ok) review.mark(q.id, 'new-wrong')

    const stat = {
      right: this.data.stat.right + (ok ? 1 : 0),
      wrong: this.data.stat.wrong + (ok ? 0 : 1)
    }

    const canHighlight = mode === 'order' || mode === 'random' || mode === 'wrong'
    const highlight = canHighlight && !ok ? highlights[q.id] || '' : ''
    const banner = ok
      ? { type: 'ok', title: '回答正确', exp: mode === 'search' ? q.exp || '' : '' }
      : { type: 'bad', title: '回答错误', sub: '正确答案：' + answerText, exp: q.exp || '', highlight }

    // 回看错题时，拖动预览和落定的题卡都复用原反馈，不重新判题。
    const snapshot = {
      idx: this.data.idx, q: q, opts: opts,
      states: states, selected: selected, correct: ok,
      answerText, submitted: true, banner: ok ? null : banner
    }
    const history = (this.data.history || []).slice(0, this.data.viewPos)
    history.push(snapshot)

    this.setData({
      states, answerText, submitted: true, correct: ok, selected, stat, banner,
      scrollTop: highlight ? this.nextScrollTop() : this.data.scrollTop,
      history: history, viewPos: history.length, reviewing: false
    }, () => this.fitWrongAnswer())
    this.refreshToday()

    if (ok && mode !== 'search') {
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
    if (!d.queue.length) return null
    if (dir === 'next' && !d.reviewing) {
      if (!d.submitted || d.correct || d.mode === 'search') return null
      const target = this.prepareQuestion(d.idx + 1)
      if (!target) return { dir, kind: 'finish' }
      return { ...target, dir, kind: 'advance', states: {}, banner: null }
    }
    const snapPane = (h, idx) => ({
      dir, kind: 'snap', idx,
      q: h.q, opts: h.opts, states: h.states, submitted: true,
      banner: h.banner,
      multi: h.q.type === 'multi'
    })
    // 已提交的现场已经在历史末尾，来回滑动时仅展示一次。
    const live = d.reviewing ? this._live : d
    const livePos = d.history.length - (live && live.submitted ? 1 : 0)
    if (dir === 'prev') {
      const i = (d.reviewing ? d.viewPos : livePos) - 1
      const h = d.history[i]
      return h ? snapPane(h, i) : null
    }
    const i = d.viewPos + 1
    if (i < livePos) return snapPane(d.history[i], i)
    // 拖动预览和松手后的主面板必须共用同一份选项、勾选和解析。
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
      this.setData({ sidePane: this._side && this._side.kind !== 'finish' ? this._side : null })
    }
    const w = this._winW || 375
    const move = this.data.sidePane ? Math.max(-w, Math.min(w, dx)) : dx * 0.2
    this._dragTo = Math.round(move)
    if (!this._dragBusy) this.flushDrag()
  },

  // 上一帧送达视图层前只记最新位置，避免 touchmove 排起一串 setData。
  flushDrag() {
    if (!this._dragging || this._dragTo === this.data.dragX) {
      this._dragBusy = false
      return
    }
    this._dragBusy = true
    this.setData({ dragX: this._dragTo }, () => this.flushDrag())
  },

  onTouchCancel() {
    if (this._settling) return
    this._sx = this._side = null
    this._dragging = false
    this.setData({ dragging: false, dragX: 0, sidePane: null })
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
    const hit = side && horizontal && Math.abs(dx) > 70 && side.dir === (dx > 0 ? 'prev' : 'next')

    if (!hit || side.kind === 'finish') {
      this.setData({ dragging: false, dragX: 0, sidePane: null })
      if (hit) this.advance(null)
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
      if (side.kind === 'advance') this.advance(side, keep)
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
    const prog = this.data.mode === 'wrong' ? {} : store.getProgress()
    if (this.data.mode === 'wrong') {
      for (const h of this.data.history) prog[h.q.id] = { s: h.correct ? 1 : 2 }
    }
    const status = id => {
      const row = prog[id]
      if (this.data.mode === 'order' && store.attempts(row) < this._orderRound) return 0
      return row ? row.s : 0
    }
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
      const s = status(id)
      if (s === 1) { done++; right++ } else if (s === 2) { done++; wrong++ }
    })

    const cells = []
    ORDER.forEach(([cat, type], gi) => {
      const list = buckets[cat + '|' + type]
      if (!list || !list.length) return
      list.sort((a, b) => a.q.num - b.q.num)
      cells.push({ kind: 'head', label: cat + ' · ' + (type === 'single' ? '单选' : '多选'), key: 'h' + gi })
      list.forEach(({ i, q }) => {
        const s = status(q.id)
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
    if (this.data.mode === 'wrong') {
      if (i === this.data.idx) return
      if (this.data.reviewing && this._live && this._live.idx === i) return this.backToLive()
      const pos = this.data.history.findIndex(h => h.idx === i)
      if (pos >= 0) {
        clearTimeout(this._nextTimer)
        return this.showSnapshot(pos)
      }
    }
    this.load(i, null, true)
  },

  noop() {},

  ...preview.actions,

  makePoster() {
    const card = poster.content(this.data)
    if (!card || this._settling || this.data.dragging) return
    preview.open.call(this, '题目图片', canvas => poster.generate(canvas, card))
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
      banner: h.banner,
      comparison: null,
      multi: h.q.type === 'multi',
      dragX: 0, sidePane: null,
      scrollTop: this.nextScrollTop(),
      anim: ''
    }, extra || {}), () => this.fitWrongAnswer())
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
    // 答对后通过答题卡回看会取消自动切题，回到现场再继续。
    if (live.correct && live.submitted) this._nextTimer = setTimeout(() => this.next(), 260)
  },

  next() {
    if (this._settling) return
    if (this.data.mode === 'wrong' && this.data.reviewing) return this.backToLive()
    this.advance(this.prepareQuestion(this.data.idx + 1))
  },

  advance(target, extra) {
    const i = target ? target.idx : this.data.total
    if (this.data.mode === 'order') store.setPosition({ order: i, id: this.data.queue[i] })
    this.showQuestion(target, null, extra)
  },

  finish() {
    const t = this.data.total
    const rate = t ? Math.round((this.data.stat.right / t) * 100) : 0
    const patch = { finished: true, rate }
    if (this.data.mode === 'wrong') {
      // 还有未在本轮出现过的错题时，可点「继续复习」再追加 20 题。
      const current = review.todayPlan(store.getWrong(), this._wrongSeen)
      patch.wrongMore = Math.min(current.due.length, review.MORE_LIMIT)
      patch.nextDue = current.nextDue
    }
    this.setData(patch)
  },

  continueWrong() {
    if (this.data.mode !== 'wrong') return
    const next = review.plan(review.MORE_LIMIT, this._wrongSeen)
    if (!next.length) {
      wx.showToast({ title: '今日错题已全部复习', icon: 'none' })
      this.setData({ wrongMore: 0 })
      return
    }
    this._wrongDone = this.data.todayDone
    if (!this._wrongSeen) this._wrongSeen = new Set()
    next.forEach(id => this._wrongSeen.add(id))
    this.setData({
      queue: next, total: next.length, idx: 0, finished: false, rate: 0,
      stat: { right: 0, wrong: 0 }, wrongMore: 0,
      history: [], viewPos: 0, reviewing: false, submitted: false, banner: null, sheetOpen: false
    }, () => {
      this.refreshToday()
      this.load(0)
    })
  },

  restart() {
    if (this.data.mode === 'order') {
      this._orderRound = orderRound(this.data.queue)
      store.setPosition({ order: 0, id: this.data.queue[0] })
    }
    this.setData({ finished: false, stat: { right: 0, wrong: 0 }, history: [], viewPos: 0 })
    if (this.data.mode === 'wrong') this.refreshToday()
    this.load(0)
  },

  goHome() {
    wx.reLaunch({ url: '/pages/index/index' })
  },

  back() {
    if (this.data.mode === 'search') {
      wx.navigateBack()
      return
    }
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
