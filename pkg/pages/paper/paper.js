const navbar = require('../../../utils/navbar')
const theme = require('../../../utils/theme')
// 答题页：一次生成 50 题整卷，可前后翻题 / 答题卡跳转；交卷前不判分、不显示对错
const store = require('../../../utils/store')
const bank = require('../../../utils/bank')
const shuffleUtil = require('../../../utils/shuffle')

const LETTERS = 'ABCDE'
const session = require('../../../utils/exam-session')
const review = require('../../../utils/wrong-review')
const share = require('../../../utils/share')
const { KEY: PAPER_KEY, SINGLE: SINGLE_TOTAL, MULTI: MULTI_TOTAL, SIZE: PAPER_SIZE } = session
const SINGLE_SCORE = 2
const MULTI_SCORE = 4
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
    slides: [],
    sections: [],
    turnDuration: 230,
    sheetOpen: false,
    submitting: false,
    isFirst: true,
    isLast: false,
    nav: navbar.metrics()
  },

  onShow() {
    theme.sync(this)
    // 作答中的试卷没有可分享的稳定页面，只引导到模拟考试入口。
    share.showMenu(['shareAppMessage'])
  },

  onShareAppMessage() {
    return share.message({ title: '模拟考试｜辐射防护 RT 刷题', path: '/pages/exam/exam' })
  },

  onLoad(options = {}) {
    const draft = options.fresh === '1' ? null : session.readDraft()
    this.paper = draft || this.createPaper()
    this.setData({ nav: navbar.metrics(), total: this.paper.qids.length })
    this.render(draft ? draft.idx : 0)
    this.persist()
  },

  onResize(event) {
    this.setData({ nav: navbar.metrics(event && event.size) })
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

  optionStates(i, opts) {
    const states = {}
    opts.forEach(o => { states[o.k] = this.paper.answers[i].includes(o.k) ? 'sel' : 'normal' })
    return states
  },

  slide(i) {
    const q = bank.byId(this.paper.qids[i])
    const opts = buildOpts(q, this.paper.maps[i])
    return { n: i + 1, q: { ...q, num: i + 1 }, opts, states: this.optionStates(i, opts) }
  },

  render(i) {
    const total = this.data.total
    if (!Number.isInteger(i) || i < 0 || i >= total) return
    // 滑块位置固定，仅挂载当前题及左右邻题，图片题也不必整卷预加载。
    const slides = this.paper.qids.map((_, j) => Math.abs(i - j) <= 1 ? this.slide(j) : { n: j + 1 })
    const cells = this.paper.answers.map((row, j) => ({ n: j + 1, done: row.length > 0, cur: i === j }))
    const sections = [
      { title: '单选题', cells: cells.slice(0, SINGLE_TOTAL) },
      { title: '多选题', cells: cells.slice(SINGLE_TOTAL) }
    ]
    const { q, opts, states } = slides[i]
    const jump = Math.abs(i - this.data.idx) > 1
    this.setData({
      idx: i, q, opts, states, slides, sections,
      answered: cells.filter(cell => cell.done).length,
      isFirst: i === 0, isLast: i === total - 1,
      turnDuration: jump ? 0 : 230
    }, () => {
      if (jump) this.setData({ turnDuration: 230 })
    })
  },

  // 按钮和答题卡也会改变 current，只消费原生手势触发的翻页。
  onSwipe(e) {
    if (e.detail.source === 'touch' && !this.data.sheetOpen) this.go(e.detail.current)
  },

  persist() {
    if (this.data.submitting) return
    try {
      wx.setStorageSync(PAPER_KEY, { ...this.paper, idx: this.data.idx, done: false })
      this._saveFailed = false
    } catch (e) {
      if (!this._saveFailed) wx.showToast({ title: '本次进度未保存，请检查存储空间', icon: 'none' })
      this._saveFailed = true
    }
  },

  onChoose(e) {
    if (this.data.submitting || this.data.sheetOpen) return
    const source = e.currentTarget && e.currentTarget.dataset
    if (source && source.index != null && Number(source.index) !== this.data.idx) return
    const i = this.data.idx
    const sel = shuffleUtil.nextSelection(this.data.q, this.data.opts, this.paper.answers[i], e.detail)
    if (!sel) return
    // 点选只更新当前题和对应的答题格，保持相邻题及图片节点不动。
    const wasDone = this.paper.answers[i].length > 0
    this.paper.answers[i] = sel
    const states = this.optionStates(i, this.data.opts)
    const done = sel.length > 0
    const section = i < SINGLE_TOTAL ? 0 : 1
    const cell = section ? i - SINGLE_TOTAL : i
    this.setData({
      states,
      ['slides[' + i + '].states']: states,
      ['sections[' + section + '].cells[' + cell + '].done']: done,
      answered: this.data.answered + Number(done) - Number(wasDone)
    })
    this.persist()
  },

  go(i) {
    if (this.data.submitting || !Number.isInteger(i) || i < 0 || i >= this.data.total || i === this.data.idx) return
    this.render(i)
    this.persist()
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
    this.persist()
    const content = this._saveFailed
      ? '最新进度未能保存，仍要退出吗？'
      : '进度已保存在本机，下次可从第 ' + (this.data.idx + 1) + ' 题继续。'
    wx.showModal({
      confirmColor: theme.modal.confirm,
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
      confirmColor: theme.modal.confirm,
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
    try {
      wx.setStorageSync(PAPER_KEY, last)
    } catch (e) {
      this.setData({ submitting: false })
      wx.showToast({ title: '交卷失败，请检查存储空间后重试', icon: 'none' })
      return
    }
    detail.forEach(d => {
      if (d.ok) return
      store.addWrong(d.qid, 'exam')
      review.mark(d.qid, 'new-wrong')
    })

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
