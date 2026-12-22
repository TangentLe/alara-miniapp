const navbar = require('../../../utils/navbar')
const theme = require('../../../utils/theme')
const store = require('../../../utils/store')
const bank = require('../../../utils/bank')
const sh = require('../../../utils/shuffle')
const highlights = require('./highlights')
const preview = require('../../../utils/poster-preview')
const poster = require('../../../utils/question-poster')
const review = require('../../../utils/wrong-review')
const share = require('../../../utils/share')

const { calcBar } = require('../../../utils/quiz-bar')

// 一轮覆盖全部题。顺序刷题进入时确定本轮，最后一题提交后仍先展示小结。
function orderRound(queue) {
  const goal = store.getRounds()
  if (goal === 1) return 1
  const progress = store.getProgress()
  let round = goal
  for (const id of queue) {
    round = Math.min(round, store.roundAttempts(progress[id]) + 1)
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
    fromShare: false,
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
    swipeTurn: 0,
    swipePane: '',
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
    share.showMenu()
    if (this.data.mode === 'wrong' && this._wrongDay && this._wrongDay !== store.dayKey(new Date())) {
      this.startWrong()
    }
  },

  onLoad(query) {
    this._shareQuery = query || {}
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
    const fromShare = mode === 'search' && query.from === 'share'
    const modeName = fromShare ? '题目练习' : fromWrongList ? '错题练习' : { order: '顺序刷题', random: '随机刷题', fav: '收藏刷题', search: '搜索练习' }[mode] || '刷题'

    this.setData({ mode, modeName, fromWrongList, fromShare, queue, total: queue.length, showGlobal: mode === 'order' || mode === 'random' }, () => {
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
    const current = review.todayPlan()
    const queue = current.queue
    this._wrongDay = current.today
    this._wrongDone = current.done
    this._wrongSeen = new Set(queue)
    if (!queue.length && !current.nextDue && !current.due.length) {
      wx.showToast({ title: '暂无错题', icon: 'none' })
    }
    this.setData({
      mode: 'wrong', modeName: '错题重做', showGlobal: false, fromWrongList: false, fromShare: false,
      queue, total: queue.length, idx: 0, finished: !queue.length, rate: 0,
      stat: { right: 0, wrong: 0 }, history: [], viewPos: 0, reviewing: false,
      submitted: false, sheetOpen: false, ...this.swipeReset(), q: null,
      wrongMore: queue.length ? 0 : Math.min(current.due.length, review.MORE_LIMIT),
      nextDue: current.nextDue
    }, () => {
      this.refreshToday()
      if (queue.length) this.load(0)
    })
  },

  toggleTheme: theme.toggle,

  onResize(event) {
    if (this._live) this._live.comparison = null
    this.setData({
      nav: navbar.quizMetrics(event && event.size),
      comparison: null,
      ...this.swipeReset()
    }, () => this.measure())
  },

  onUnload() {
    this._posterTask = null
    this._measurement = (this._measurement || 0) + 1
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
      : store.getStats(bank.TOTAL, store.getRounds(), mode === 'order' ? this._orderRound : 1)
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
    const wrap = answered || progress
    const end = wrap ? i + total : total
    for (let pos = i; pos < end; pos++) {
      const idx = wrap ? pos % total : pos
      if (answered && answered.has(idx)) continue
      const id = queue[idx]
      if (progress && store.roundAttempts(progress[id]) >= (this._orderRound || 1)) continue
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

  showQuestion(target, anim) {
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
      ...this.swipeReset()
    }
    this.setData(next, () => { if (anim) this.setData({ anim }) })
  },

  /** scroll-view 的 scroll-top 需要用细微变化触发（0 → 1 → 0） */
  nextScrollTop() {
    this._st = this._st === 1 ? 0 : 1
    return this._st
  },

  onChoose(e) {
    if (this.data.dragging) return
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
    if (this.data.dragging) return
    const { submitted, multi, opts } = this.data
    if (submitted || !multi) return
    const all = opts.map(o => o.k)
    const states = {}
    all.forEach(k => { states[k] = 'sel' })
    this.setData({ selected: all, states })
  },

  onConfirm() {
    if (this.data.dragging) return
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

  swipeReset() {
    this._side = null
    this._nextPreview = null
    return { dragging: false, swipeTurn: this.data.swipeTurn + 1, swipePane: '', sidePane: null }
  },

  onSwipePreview({ turn, dir, request }) {
    const d = this.data
    if (turn !== d.swipeTurn || d.finished || (d.correct && !d.reviewing)) return
    // 同一次拖动中反向再滑回，复用刚才露出的下一题，避免重新打乱选项。
    const side = dir === 'next' && this._nextPreview ? this._nextPreview : this.sideTarget(dir)
    if (dir === 'next') this._nextPreview = side
    this._side = side
    const finish = side && side.kind === 'finish'
    this.setData({
      dragging: true, anim: '',
      sidePane: finish ? null : side,
      swipePane: dir + (!side ? '-edge' : finish ? '-finish' : '') + ':' + request
    })
  },

  // 只提交已预览的那份题目，回弹和过期帧不改变答题记录。
  onSwipeEnd({ turn, dir }) {
    if (turn !== this.data.swipeTurn || !this.data.dragging) return
    const side = this._side
    if (!side || side.dir !== dir) return this.setData(this.swipeReset())
    if (side.kind === 'finish') return this.advance(null)
    if (side.kind === 'advance') return this.advance(side)
    if (side.kind === 'snap') return this.showSnapshot(side.idx)
    this.backToLive()
  },

  /** 答题卡：按分类+题型分组列出队列 */
  onOpenSheet() {
    if (this.data.dragging) return
    const { queue, idx } = this.data
    const prog = this.data.mode === 'wrong' ? {} : store.getProgress()
    if (this.data.mode === 'wrong') {
      for (const h of this.data.history) prog[h.q.id] = { s: h.correct ? 1 : 2 }
    }
    const status = id => {
      const row = prog[id]
      if (this.data.mode === 'order' && store.roundAttempts(row) < this._orderRound) return 0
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
    if (!card || this.data.dragging) return
    preview.open.call(this, '题目图片', canvas => poster.generate(canvas, card))
  },

  /** 回看第 pos 道做过的题 */
  showSnapshot(pos) {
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
      banner: h.banner,
      comparison: null,
      multi: h.q.type === 'multi',
      ...this.swipeReset(),
      scrollTop: this.nextScrollTop(),
      anim: ''
    }, () => this.fitWrongAnswer())
  },

  /** 回到当前正在做的题：恢复进入回看前的现场，选项顺序保持原样 */
  backToLive() {
    const live = this._live
    if (!live) return
    this.setData({
      ...live,
      reviewing: false,
      viewPos: this.data.history.length,
      anim: '',
      ...this.swipeReset(),
      scrollTop: this.nextScrollTop()
    }, () => this.fitWrongAnswer())
    // 答对后通过答题卡回看会取消自动切题，回到现场再继续。
    if (live.correct && live.submitted) this._nextTimer = setTimeout(() => this.next(), 260)
  },

  next() {
    if (this.data.dragging) return
    if (this.data.mode === 'wrong' && this.data.reviewing) return this.backToLive()
    this.advance(this.prepareQuestion(this.data.idx + 1))
  },

  advance(target) {
    const i = target ? target.idx : this.data.total
    if (this.data.mode === 'order') store.setPosition({ order: i, id: this.data.queue[i] })
    this.showQuestion(target, null)
  },

  finish() {
    const t = this.data.total
    const rate = t ? Math.round((this.data.stat.right / t) * 100) : 0
    const patch = { finished: true, rate, ...this.swipeReset() }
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
    const { mode, finished, queue } = this.data
    if (mode === 'order') {
      if (!finished || !queue.length) return
      this._orderRound = store.startNextRound(queue, this._orderRound)
    }
    this.setData({
      finished: false, rate: 0, stat: { right: 0, wrong: 0 }, history: [], viewPos: 0,
      sheetOpen: false, sheetCells: [], sheetDone: 0, sheetRight: 0, sheetWrong: 0
    })
    if (mode === 'wrong' || mode === 'order') this.refreshToday()
    this.load(0)
  },

  goHome() {
    wx.reLaunch({ url: '/pages/index/index' })
  },

  /** 分享到朋友圈只能在当前页面路径后追加 query，不能换路径。 */
  shareQuery() {
    const q = this.data.q
    if (q && !this.data.finished) return 'mode=search&id=' + encodeURIComponent(q.id) + '&from=share'
    const query = this._shareQuery || {}
    const mode = this.data.mode || query.mode || 'order'
    if (mode === 'search') {
      const id = query.id || (q && q.id)
      return id ? 'mode=search&id=' + encodeURIComponent(id) + '&from=share' : ''
    }
    return 'mode=' + encodeURIComponent(mode)
  },

  onShareAppMessage() {
    const q = this.data.q
    if (q && !this.data.finished) {
      return share.message({ title: share.questionTitle(q), path: share.quizLink(q.id) })
    }
    if (this.data.finished && this.data.total) {
      return share.message({
        title: '辐射防护 RT 刷题｜本轮完成 ' + this.data.total + ' 题，正确率 ' + (this.data.rate || 0) + '%',
        path: share.HOME
      })
    }
    return share.message({ title: share.TITLE, path: share.HOME })
  },

  onShareTimeline() {
    const q = this.data.q
    const title = q && !this.data.finished ? share.questionTitle(q) : share.TITLE
    return share.timeline({ title, query: this.shareQuery() })
  },

  back() {
    if (this.data.mode === 'search') {
      // 从分享卡片直接进入时页面栈只有当前页，返回首页而不是停在原地。
      const stack = typeof getCurrentPages === 'function' ? getCurrentPages() : null
      if (!stack || stack.length > 1) wx.navigateBack()
      else wx.reLaunch({ url: '/pages/index/index' })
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
