const theme = require('../../../utils/theme')
// 答题页：一次生成 50 题整卷，可前后翻题 / 答题卡跳转；交卷前不判分、不显示对错
const store = require('../../../utils/store')
const bank = require('../../../utils/bank')
const shuffleUtil = require('../../../utils/shuffle')

const LETTERS = 'ABCDE'
const PAPER_KEY = 'qz_lastExam'
const PAPER_SIZE = 50
const SINGLE_SCORE = 2
const MULTI_SCORE = 4
const SINGLE_TOTAL = 40
const MULTI_TOTAL = 10
const PASS_SCORE = 90

function pad2(n) {
  return n < 10 ? '0' + n : '' + n
}

/** 当天真实时间，格式 2026-12-08 20:15 */
function stamp() {
  const d = new Date()
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
    ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes())
}

/** 由「展示顺序 → 原始字母」映射还原展示选项 */
function buildOpts(q, map) {
  if (!q || !map) return []
  return map.map((origin, i) => {
    const o = q.opts.filter(x => x.k === origin)[0] || { t: '', i: '' }
    return { k: LETTERS[i], t: o.t, i: o.i }
  })
}

Page({
  data: {
    darkMode: theme.isDark(),
    idx: 0,
    total: PAPER_SIZE,
    q: null,
    opts: [],
    states: {},
    answered: 0,
    cells: [],
    sheetOpen: false,
    submitting: false,
    isFirst: true,
    isLast: false,
    isMulti: false,
    statusBar: 20,
    rightPad: 16
  },

  onShow() { theme.sync(this) },

  onLoad() {
    this.setupNav()
    this.paper = this.createPaper()
    this.setData({ total: this.paper.qids.length })
    this.persist()
    this.render(0)
  },

  /** 自定义导航栏：状态栏高度 + 避让右上角胶囊按钮 */
  setupNav() {
    let statusBar = 20
    let rightPad = 16
    try {
      const win = wx.getWindowInfo
        ? wx.getWindowInfo()
        : (wx.getSystemInfoSync ? wx.getSystemInfoSync() : null)
      if (win && win.statusBarHeight) statusBar = win.statusBarHeight
      const menu = wx.getMenuButtonBoundingClientRect
        ? wx.getMenuButtonBoundingClientRect()
        : null
      if (menu && win && win.windowWidth && menu.left) {
        rightPad = Math.max(win.windowWidth - menu.left + 8, 8)
      }
    } catch (e) {}
    this.setData({ statusBar: statusBar, rightPad: rightPad })
  },

  /** 抽 50 题，并为每题生成一次性的选项展示顺序（整卷内保持不变） */
  createPaper() {
    const qids = bank.makePaper().slice(0, PAPER_SIZE)
    const maps = qids.map(id => {
      const q = bank.byId(id)
      return q ? shuffleUtil.makeOptions(q).map(o => o.origin) : []
    })
    return {
      qids: qids,
      maps: maps,
      answers: qids.map(() => [])
    }
  },

  render(i) {
    const total = this.data.total
    if (i < 0 || i >= total) return
    const q = bank.byId(this.paper.qids[i])
    if (!q) return
    const sel = this.paper.answers[i] || []
    const opts = buildOpts(q, this.paper.maps[i])
    const states = {}
    opts.forEach(o => { states[o.k] = sel.indexOf(o.k) >= 0 ? 'sel' : 'normal' })
    this.setData({
      idx: i,
      q: Object.assign({}, q, { num: i + 1 }),
      opts: opts,
      states: states,
      isFirst: i === 0,
      isLast: i === total - 1,
      isMulti: q.type === 'multi'
    })
    this.syncSheet(i)
  },

  /** 答题卡格子与已答数量 */
  syncSheet(current) {
    const cells = this.paper.qids.map((qid, i) => ({
      n: i + 1,
      done: (this.paper.answers[i] || []).length > 0,
      cur: i === current
    }))
    let answered = 0
    cells.forEach(c => { if (c.done) answered++ })
    this.setData({ cells: cells, answered: answered })
  },

  /** 把当前作答状态写入本地，供成绩页读取 */
  persist() {
    const rec = {
      qids: this.paper.qids.slice(),
      maps: this.paper.maps.map(m => m.slice()),
      answers: this.paper.answers.map(a => (a || []).slice()),
      done: false
    }
    try { wx.setStorageSync(PAPER_KEY, rec) } catch (e) {}
  },

  onChoose(e) {
    if (this.data.submitting) return
    const k = e.detail.k
    if (!k) return
    const i = this.data.idx
    const q = this.data.q
    if (!q) return
    let sel = (this.paper.answers[i] || []).slice()
    if (q.type === 'single') {
      sel = [k]
    } else {
      const p = sel.indexOf(k)
      if (p >= 0) sel.splice(p, 1)
      else sel.push(k)
    }
    this.paper.answers[i] = sel
    this.render(i)
    this.persist()
  },

  go(i) {
    if (i < 0 || i >= this.data.total || i === this.data.idx) return
    this.render(i)
    wx.pageScrollTo({ scrollTop: 0, duration: 0 })
  },

  onPrev() {
    if (this.data.isFirst) return
    this.go(this.data.idx - 1)
  },

  onNext() {
    if (this.data.isLast) return
    this.go(this.data.idx + 1)
  },

  goTo(e) {
    const n = Number(e.currentTarget.dataset.n)
    if (!n) return
    this.setData({ sheetOpen: false })
    this.go(n - 1)
  },

  openSheet() {
    this.setData({ sheetOpen: true })
  },

  closeSheet() {
    this.setData({ sheetOpen: false })
  },

  onBack() {
    this.setData({ sheetOpen: false })
    const left = this.data.total - this.data.answered
    const content = left > 0
      ? '还有 ' + left + ' 道题未作答，退出后本次作答不会保留，确认退出？'
      : '退出后本次作答不会保留，确认退出？'
    wx.showModal({
      title: '退出答题',
      content: content,
      confirmText: '退出',
      success: res => {
        if (!res.confirm) return
        wx.navigateBack({ delta: 1, fail: () => wx.reLaunch({ url: '/pages/exam/exam' }) })
      }
    })
  },

  onSubmit() {
    if (this.data.submitting) return
    const left = this.data.total - this.data.answered
    const content = left > 0
      ? '还有 ' + left + ' 道题未作答，交卷后不能再修改，确认交卷？'
      : '交卷后立即判分，不能再修改，确认交卷？'
    wx.showModal({
      title: '确认交卷',
      content: content,
      confirmText: '交卷',
      success: res => {
        if (res.confirm) this.finish()
      }
    })
  },

  /** 交卷：判分、记错题、写历史，然后跳成绩页 */
  finish() {
    if (this.data.submitting) return
    this.setData({ submitting: true, sheetOpen: false })

    const p = this.paper
    let score = 0
    let singleScore = 0
    let multiScore = 0
    let singleRight = 0
    let multiRight = 0
    const detail = []

    p.qids.forEach((qid, i) => {
      const q = bank.byId(qid)
      if (!q) return
      const map = p.maps[i] || []
      const sel = (p.answers[i] || []).slice()
      // 展示字母 → 原始字母，用于与题库答案比对
      const originSel = sel
        .map(k => map[LETTERS.indexOf(k)])
        .filter(Boolean)
      const picked = originSel.slice().sort().join(',')
      const answer = (q.ans || []).slice().sort().join(',')
      // 多选必须与答案集合完全一致，不设部分分
      const ok = picked === answer && originSel.length === (q.ans || []).length
      const right = []
      map.forEach((origin, di) => {
        if ((q.ans || []).indexOf(origin) >= 0) right.push(LETTERS[di])
      })
      const isMulti = q.type === 'multi'
      if (ok) {
        score += isMulti ? MULTI_SCORE : SINGLE_SCORE
        if (isMulti) {
          multiScore += MULTI_SCORE
          multiRight++
        } else {
          singleScore += SINGLE_SCORE
          singleRight++
        }
      } else {
        store.addWrong(qid, 'exam')
      }
      detail.push({
        i: i + 1,
        qid: qid,
        map: map.slice(),
        sel: sel.slice(),
        ok: ok,
        right: right
      })
    })

    const rightCount = singleRight + multiRight
    const wrongCount = p.qids.length - rightCount
    const date = stamp()
    const pass = score >= PASS_SCORE

    const last = {
      done: true,
      date: date,
      score: score,
      pass: pass,
      singleScore: singleScore,
      multiScore: multiScore,
      singleRight: singleRight,
      multiRight: multiRight,
      singleTotal: SINGLE_TOTAL,
      multiTotal: MULTI_TOTAL,
      totalScore: SINGLE_TOTAL * SINGLE_SCORE + MULTI_TOTAL * MULTI_SCORE,
      passScore: PASS_SCORE,
      right: rightCount,
      wrong: wrongCount,
      qids: p.qids.slice(),
      maps: p.maps.map(m => m.slice()),
      answers: p.answers.map(a => (a || []).slice()),
      detail: detail
    }
    try { wx.setStorageSync(PAPER_KEY, last) } catch (e) {}

    store.addHistory({
      date: date,
      score: score,
      pass: pass,
      right: rightCount,
      wrong: wrongCount
    })

    wx.redirectTo({ url: '/pkg/pages/result/result' })
  }
})
